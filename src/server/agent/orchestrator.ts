import crypto from 'node:crypto';
import { stepCountIs, streamText } from 'ai';
import type { ModelMessage } from 'ai';
import type {
  ChatMessage,
  CheckInQuestion,
  ProviderSelection,
  SSEEvent,
  SuggestedNextStep,
  ToolActivity,
  VisualArtifact,
} from '../../shared/types.js';
import { resolveLanguageModel } from '../config.js';
import { getRepoGitState } from '../knowledge/gitWatcher.js';
import { scanOrRefreshRepoKnowledge } from '../knowledge/scannerAgent.js';
import { cloneLearningState } from '../session/learningEngine.js';
import { saveSession, updateSessionKnowledge } from '../session/sessionStore.js';
import type { InternalSession } from '../session/sessionStore.js';
import { detectRecalibrationSignal } from '../session/stageMachine.js';
import { createAgentTools } from '../tools/agentTools.js';
import { checkD2Available } from '../tools/visualTools.js';
import { runDemoTurn } from './demoAgent.js';
import { buildSystemPrompt } from './systemPrompt.js';

const sessionTurnQueues = new Map<string, Promise<unknown>>();

function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  if (typeof value === 'string' && value.trim()) return new Error(value);
  return new Error('Unexpected agent stream error.');
}

async function consumeStreamText(
  fullStream: AsyncIterable<{ type: string; text?: string; error?: unknown }>,
  opts: {
    abortSignal?: AbortSignal;
    getStreamError: () => unknown;
    onDelta: (delta: string) => void;
  }
): Promise<void> {
  let chunkError: unknown = null;
  for await (const part of fullStream) {
    if (part.type === 'text-delta' && part.text) {
      opts.onDelta(part.text);
    } else if (part.type === 'error' && !chunkError) {
      chunkError = part.error;
    }
  }
  if (opts.abortSignal?.aborted) {
    throw new Error('Request aborted.');
  }
  const err = opts.getStreamError() ?? chunkError;
  if (err) {
    throw toError(err);
  }
}

function runSerializedForSession<T>(sessionId: string, task: () => Promise<T>): Promise<T> {
  const prev = sessionTurnQueues.get(sessionId) ?? Promise.resolve();
  const next = prev.then(task, task);
  const tail = next.catch(() => undefined);
  sessionTurnQueues.set(sessionId, tail);
  return next.finally(() => {
    if (sessionTurnQueues.get(sessionId) === tail) {
      sessionTurnQueues.delete(sessionId);
    }
  });
}

export async function runOnboardingTurn(
  session: InternalSession,
  userText: string,
  emit: (event: SSEEvent) => void,
  providerOverride?: ProviderSelection,
  options?: { abortSignal?: AbortSignal }
): Promise<ChatMessage> {
  return runSerializedForSession(session.id, () =>
    runOnboardingTurnInternal(session, userText, emit, providerOverride, options)
  );
}

async function runOnboardingTurnInternal(
  session: InternalSession,
  userText: string,
  emit: (event: SSEEvent) => void,
  providerOverride?: ProviderSelection,
  options?: { abortSignal?: AbortSignal }
): Promise<ChatMessage> {
  if (options?.abortSignal?.aborted) {
    throw new Error('Request aborted.');
  }

  const userMessage: ChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'user',
    content: userText,
    createdAt: new Date().toISOString(),
    stage: session.currentStage,
    topicTitle: session.learning.activeTopicTitle,
  };
  session.messages.push(userMessage);

  // Immediately honor explicit level recalibration requests from user text
  const recalibrated = detectRecalibrationSignal(userText, session.diagnostic.inferredLevel);
  if (recalibrated) {
    session.diagnostic.inferredLevel = recalibrated;
    session.diagnostic.completed = true;
    emit({
      type: 'session-state',
      currentStage: session.currentStage,
      completedStages: [...session.completedStages].sort((a, b) => a - b),
      diagnostic: { ...session.diagnostic },
      learning: cloneLearningState(session.learning),
      knowledgeStatus: session.knowledgeStatus ? { ...session.knowledgeStatus } : undefined,
      observedFilesCount: session.observedFiles.size,
      observedCommitsCount: session.observedCommits.size,
    });
  }

  if (providerOverride) {
    session.provider = providerOverride;
  }
  const activeProvider = session.provider;
  const visuals: VisualArtifact[] = [];
  const toolActivities: ToolActivity[] = [];
  let turnCheckInQuestions: CheckInQuestion[] | undefined;
  let turnSuggestedNextSteps: SuggestedNextStep[] | undefined;

  const recordVisual = (v: VisualArtifact) => visuals.push(v);
  const recordActivity = (a: ToolActivity) => {
    const idx = toolActivities.findIndex((existing) => existing.id === a.id);
    if (idx >= 0) toolActivities[idx] = a;
    else toolActivities.push(a);
  };

  // Auto-detect git pull / HEAD updates before turn execution and incrementally refresh Knowledge Map
  await ensureSessionKnowledgeFreshBeforeTurn(session, activeProvider, {
    emit,
    recordActivity,
  });
  const recordLessonFooter = (footer: {
    checkInQuestions?: CheckInQuestion[];
    suggestedNextSteps?: SuggestedNextStep[];
  }) => {
    if (footer.checkInQuestions !== undefined) {
      turnCheckInQuestions = footer.checkInQuestions;
    }
    if (footer.suggestedNextSteps !== undefined) {
      turnSuggestedNextSteps = footer.suggestedNextSteps;
    }
  };

  let fullText = '';

  const recordVisualAndMaybeAnchor = (v: VisualArtifact, isLiveLlmTurn: boolean) => {
    visuals.push(v);
    if (isLiveLlmTurn && fullText.trim().length > 0 && !fullText.includes(`[[visual:${v.id}]]`)) {
      const anchor = `\n\n[[visual:${v.id}]]\n\n`;
      fullText += anchor;
      emit({ type: 'text-delta', delta: anchor });
    }
  };

  try {
    const model = resolveLanguageModel(activeProvider, { sessionKey: session.id });

    if (!model) {
      fullText = await runDemoTurn(session, userText, {
        emit,
        recordVisual: (v) => recordVisualAndMaybeAnchor(v, false),
        recordActivity,
        recordLessonFooter,
        recalibrated,
      });
    } else {
      const d2Available = await checkD2Available();
      const tools = createAgentTools(session, {
        emit,
        recordVisual: (v) => recordVisualAndMaybeAnchor(v, true),
        recordActivity,
        recordLessonFooter,
      });

      const system = buildSystemPrompt(session, { d2Available });
      const conversation: ModelMessage[] = session.messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      let streamError: unknown = null;
      const result = streamText({
        model,
        system,
        messages: conversation,
        tools,
        stopWhen: stepCountIs(14),
        temperature: 0.5,
        abortSignal: options?.abortSignal,
        onError: ({ error }) => {
          if (!streamError) streamError = error;
        },
      });

      await consumeStreamText(result.fullStream, {
        abortSignal: options?.abortSignal,
        getStreamError: () => streamError,
        onDelta: (delta) => {
          fullText += delta;
          emit({ type: 'text-delta', delta });
        },
      });

      // If the model spent its steps calling tools without producing prose, run one tool-free synthesis pass
      if (!fullText.trim() && toolActivities.length > 0) {
        let responseMessages: ModelMessage[] = [];
        try {
          const resp = await result.response;
          if (Array.isArray(resp.messages)) {
            responseMessages = resp.messages;
          }
        } catch {
          // Proceed with conversation history if response metadata could not be collected
        }

        const synthesisMessages: ModelMessage[] = [
          ...conversation,
          ...responseMessages,
          {
            role: 'user',
            content:
              'You have finished inspecting the repository and running tools for this turn. Now write the complete, clear Markdown onboarding explanation for the learner directly without calling any tools.',
          },
        ];

        let synthError: unknown = null;
        const synthResult = streamText({
          model,
          system,
          messages: synthesisMessages,
          temperature: 0.5,
          abortSignal: options?.abortSignal,
          onError: ({ error }) => {
            if (!synthError) synthError = error;
          },
        });

        await consumeStreamText(synthResult.fullStream, {
          abortSignal: options?.abortSignal,
          getStreamError: () => synthError,
          onDelta: (delta) => {
            fullText += delta;
            emit({ type: 'text-delta', delta });
          },
        });
      }

      // Final empty-output guard for live LLM turns
      if (!fullText.trim()) {
        if (visuals.length > 0) {
          const fallbackAnchors = visuals.map((v) => `[[visual:${v.id}]]`).join('\n\n');
          fullText = fallbackAnchors;
          emit({ type: 'text-delta', delta: fallbackAnchors });
        } else {
          throw new Error(
            'The model returned an empty response. Please retry or check your provider settings.'
          );
        }
      }
    }
  } catch (err) {
    const idx = session.messages.findIndex((m) => m.id === userMessage.id);
    if (idx >= 0) {
      session.messages.splice(idx, 1);
    }
    const message = err instanceof Error ? err.message : 'Unexpected agent error.';
    if (!options?.abortSignal?.aborted) {
      emit({ type: 'error', error: message });
    }
    throw err;
  }

  const assistantMessage: ChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'assistant',
    content: fullText.trim() || '(No response text generated.)',
    createdAt: new Date().toISOString(),
    stage: session.currentStage,
    topicTitle: session.learning.activeTopicTitle,
    visuals: visuals.length > 0 ? visuals : undefined,
    toolActivities: toolActivities.length > 0 ? toolActivities : undefined,
    checkInQuestions:
      turnCheckInQuestions && turnCheckInQuestions.length > 0 ? turnCheckInQuestions : undefined,
    suggestedNextSteps:
      turnSuggestedNextSteps && turnSuggestedNextSteps.length > 0
        ? turnSuggestedNextSteps
        : undefined,
  };

  session.messages.push(assistantMessage);
  session.updatedAt = new Date().toISOString();
  saveSession(session);

  emit({
    type: 'session-state',
    currentStage: session.currentStage,
    completedStages: [...session.completedStages].sort((a, b) => a - b),
    diagnostic: { ...session.diagnostic },
    learning: cloneLearningState(session.learning),
    knowledgeStatus: session.knowledgeStatus ? { ...session.knowledgeStatus } : undefined,
    observedFilesCount: session.observedFiles.size,
    observedCommitsCount: session.observedCommits.size,
  });
  emit({ type: 'done', message: assistantMessage });

  return assistantMessage;
}

async function ensureSessionKnowledgeFreshBeforeTurn(
  session: InternalSession,
  provider: ProviderSelection,
  callbacks: {
    emit: (event: SSEEvent) => void;
    recordActivity: (activity: ToolActivity) => void;
  }
): Promise<void> {
  try {
    if (!session.knowledgeMap) {
      const scanned = await scanOrRefreshRepoKnowledge(session.repoPath, {
        recon: session.rootRecon,
        provider,
        skipLlmSynthesis: provider.provider === 'demo',
      });
      updateSessionKnowledge(session, scanned.knowledgeMap, scanned.status);
      return;
    }

    if (!session.rootRecon.isGitRepo || !session.knowledgeMap.headCommit) {
      return;
    }

    const gitState = await getRepoGitState(session.repoPath);
    if (!gitState.headCommit || gitState.headCommit === session.knowledgeMap.headCommit) {
      return;
    }

    const oldShort = session.knowledgeMap.headCommit.slice(0, 7);
    const newShort = gitState.headCommit.slice(0, 7);
    const actId = `act_${crypto.randomUUID().slice(0, 8)}`;
    const running: ToolActivity = {
      id: actId,
      toolName: 'refresh_knowledge_map',
      summary: `Detected git update (${oldShort} → ${newShort}) — incrementally refreshing Knowledge Map…`,
      target: newShort,
      status: 'running',
    };
    callbacks.emit({ type: 'tool-activity', activity: running });

    const refreshed = await scanOrRefreshRepoKnowledge(session.repoPath, {
      recon: session.rootRecon,
      provider,
      trigger: 'git-pull-auto',
      skipLlmSynthesis: provider.provider === 'demo',
    });
    updateSessionKnowledge(session, refreshed.knowledgeMap, refreshed.status);

    const completed: ToolActivity = {
      id: actId,
      toolName: 'refresh_knowledge_map',
      summary: `Auto-refreshed Knowledge Map after git update (${oldShort} → ${newShort}, ${refreshed.changedFilesCount} file${refreshed.changedFilesCount === 1 ? '' : 's'} updated)`,
      target: newShort,
      status: 'completed',
    };
    callbacks.recordActivity(completed);
    callbacks.emit({ type: 'tool-activity', activity: completed });
    callbacks.emit({
      type: 'session-state',
      currentStage: session.currentStage,
      completedStages: [...session.completedStages].sort((a, b) => a - b),
      diagnostic: { ...session.diagnostic },
      learning: cloneLearningState(session.learning),
      knowledgeStatus: session.knowledgeStatus ? { ...session.knowledgeStatus } : undefined,
      observedFilesCount: session.observedFiles.size,
      observedCommitsCount: session.observedCommits.size,
    });
  } catch {
    // Non-fatal: continue onboarding turn with existing knowledge map
  }
}
