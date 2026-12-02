import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SSEEvent } from '../src/shared/types.js';
import { runOnboardingTurn } from '../src/server/agent/orchestrator.js';
import { disposeAgySessionWorker } from '../src/server/agyLanguageModel.js';
import { resetKnowledgeCache } from '../src/server/knowledge/knowledgeStore.js';
import { createSession, resetSessionsCache } from '../src/server/session/sessionStore.js';
import { resetSettingsCache } from '../src/server/settingsStore.js';
import { runRootRecon } from '../src/server/tools/rootRecon.js';

const ENV_KEYS = [
  'SCAVENGER_CONFIG_PATH',
  'SCAVENGER_KNOWLEDGE_DIR',
  'SCAVENGER_SESSIONS_DIR',
  'SCAVENGER_AGY_BIN',
  'MOCK_AGY_ORCH_MODE',
] as const;

async function createOrchestratorMockAgy(dir: string): Promise<string> {
  const scriptPath = path.join(dir, 'mock-agy-orch');
  const script = `#!/usr/bin/env node
const readline = require('node:readline');

const args = process.argv.slice(2);
const mode = process.env.MOCK_AGY_ORCH_MODE || 'ok';

if (args.includes('--input-format') && args.includes('stream-json')) {
  process.stdout.write(JSON.stringify({
    event: 'init',
    conversation_id: 'conv_orch_' + process.pid,
    init: { model: 'gemini-4-neon-high', cwd: process.cwd(), permission_mode: 'plan' },
  }) + '\\n');

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let stepIndex = 0;

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return;
    }
    const content = parsed?.message?.content || '';
    stepIndex += 1;
    const delayMs = mode === 'concurrent-tools' ? 80 : 20;

    setTimeout(() => {
      if (mode === 'stream-error') {
        process.stdout.write(JSON.stringify({
          event: 'result',
          result: {
            conversation_id: 'conv_orch_' + process.pid,
            status: 'ERROR',
            error: 'Simulated provider failure',
          },
        }) + '\\n');
        return;
      }

      if (mode === 'empty-success') {
        process.stdout.write(JSON.stringify({
          event: 'result',
          result: {
            conversation_id: 'conv_orch_' + process.pid,
            status: 'SUCCESS',
            response: '',
            usage: { input_tokens: 10, output_tokens: 0, total_tokens: 10 },
          },
        }) + '\\n');
        return;
      }

      if (mode === 'tool-zero-prose') {
        if (content.includes('without calling any tools')) {
          const synth = 'Synthesized explanation after inspecting the Knowledge Map.';
          process.stdout.write(JSON.stringify({
            event: 'step_update',
            step_update: { step_index: stepIndex, state: 'DONE', step_type: 'agent_response', text_delta: synth },
          }) + '\\n');
          process.stdout.write(JSON.stringify({
            event: 'result',
            result: {
              conversation_id: 'conv_orch_' + process.pid,
              status: 'SUCCESS',
              response: synth,
              usage: { input_tokens: 50, output_tokens: 12, total_tokens: 62 },
            },
          }) + '\\n');
          return;
        }

        if (stepIndex === 1) {
          const tc = '<scavenger_tool_call>{"name":"query_knowledge_map","arguments":{"queryType":"overview"}}</scavenger_tool_call>';
          process.stdout.write(JSON.stringify({
            event: 'step_update',
            step_update: { step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: tc },
          }) + '\\n');
          process.stdout.write(JSON.stringify({
            event: 'result',
            result: {
              conversation_id: 'conv_orch_' + process.pid,
              status: 'SUCCESS',
              response: tc,
              usage: { input_tokens: 40, output_tokens: 10, total_tokens: 50 },
            },
          }) + '\\n');
          return;
        }

        // Step 2 returns empty text despite tool results
        process.stdout.write(JSON.stringify({
          event: 'result',
          result: {
            conversation_id: 'conv_orch_' + process.pid,
            status: 'SUCCESS',
            response: '',
            usage: { input_tokens: 60, output_tokens: 0, total_tokens: 60 },
          },
        }) + '\\n');
        return;
      }

      if (mode === 'concurrent-tools') {
        if (stepIndex === 1) {
          const tc = '<scavenger_tool_call>{"name":"query_knowledge_map","arguments":{"queryType":"overview"}}</scavenger_tool_call>';
          process.stdout.write(JSON.stringify({
            event: 'step_update',
            step_update: { step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: tc },
          }) + '\\n');
          process.stdout.write(JSON.stringify({
            event: 'result',
            result: {
              conversation_id: 'conv_orch_' + process.pid,
              status: 'SUCCESS',
              response: tc,
              usage: { input_tokens: 40, output_tokens: 10, total_tokens: 50 },
            },
          }) + '\\n');
          return;
        }

        const msg = 'Concurrent turn completed cleanly on step ' + stepIndex + '.';
        process.stdout.write(JSON.stringify({
          event: 'step_update',
          step_update: { step_index: stepIndex, state: 'DONE', step_type: 'agent_response', text_delta: msg },
        }) + '\\n');
        process.stdout.write(JSON.stringify({
          event: 'result',
          result: {
            conversation_id: 'conv_orch_' + process.pid,
            status: 'SUCCESS',
            response: msg,
            usage: { input_tokens: 50, output_tokens: 12, total_tokens: 62 },
          },
        }) + '\\n');
        return;
      }

      const ok = 'Standard mock response.';
      process.stdout.write(JSON.stringify({
        event: 'step_update',
        step_update: { step_index: stepIndex, state: 'DONE', step_type: 'agent_response', text_delta: ok },
      }) + '\\n');
      process.stdout.write(JSON.stringify({
        event: 'result',
        result: {
          conversation_id: 'conv_orch_' + process.pid,
          status: 'SUCCESS',
          response: ok,
        },
      }) + '\\n');
    }, delayMs);
  });
}
`;

  await fs.writeFile(scriptPath, script, { encoding: 'utf8', mode: 0o755 });
  await fs.chmod(scriptPath, 0o755);
  return scriptPath;
}

describe('orchestrator stream errors, concurrency, and empty-prose recovery', () => {
  let tempDir: string;
  let tempRepo: string;
  let mockAgyPath: string;
  const activeSessionIds: string[] = [];
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(async () => {
    for (const k of ENV_KEYS) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }

    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scavenger-orch-err-'));
    tempRepo = path.join(tempDir, 'repo');
    await fs.mkdir(path.join(tempRepo, 'src'), { recursive: true });
    await fs.writeFile(path.join(tempRepo, 'README.md'), '# Sample Repo\n');
    await fs.writeFile(path.join(tempRepo, 'package.json'), '{"name":"sample-repo"}');
    await fs.writeFile(path.join(tempRepo, 'src', 'index.ts'), 'export const ok = true;\n');

    process.env.SCAVENGER_CONFIG_PATH = path.join(tempDir, 'config.json');
    process.env.SCAVENGER_KNOWLEDGE_DIR = path.join(tempDir, 'knowledge');
    process.env.SCAVENGER_SESSIONS_DIR = path.join(tempDir, 'sessions');

    mockAgyPath = await createOrchestratorMockAgy(tempDir);
    process.env.SCAVENGER_AGY_BIN = mockAgyPath;

    resetSettingsCache();
    resetSessionsCache();
    resetKnowledgeCache();
  });

  afterEach(async () => {
    for (const id of activeSessionIds.splice(0)) {
      disposeAgySessionWorker(id);
    }
    resetSettingsCache();
    resetSessionsCache();
    resetKnowledgeCache();
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  async function createAgyTestSession() {
    const recon = await runRootRecon(tempRepo);
    const session = createSession(recon, {
      provider: 'agy',
      model: 'gemini-4-neon-high',
    });
    activeSessionIds.push(session.id);
    return session;
  }

  it('propagates stream errors, emits SSE error without done, and rolls back orphaned user message', async () => {
    process.env.MOCK_AGY_ORCH_MODE = 'stream-error';
    const session = await createAgyTestSession();
    const initialMessagesCount = session.messages.length;
    const events: SSEEvent[] = [];

    await expect(
      runOnboardingTurn(session, 'Explain the architecture', (e) => events.push(e))
    ).rejects.toThrow('Simulated provider failure');

    const errorEvents = events.filter((e) => e.type === 'error');
    const doneEvents = events.filter((e) => e.type === 'done');

    expect(errorEvents.length).toBe(1);
    if (errorEvents[0]?.type === 'error') {
      expect(errorEvents[0].error).toContain('Simulated provider failure');
    }
    expect(doneEvents.length).toBe(0);
    expect(session.messages.length).toBe(initialMessagesCount);
    expect(
      session.messages.some((m) => m.content === '(No response text generated.)')
    ).toBe(false);
  });

  it('runs a tool-free synthesis recovery pass when tool calls finish with zero prose', async () => {
    process.env.MOCK_AGY_ORCH_MODE = 'tool-zero-prose';
    const session = await createAgyTestSession();
    const events: SSEEvent[] = [];

    const msg = await runOnboardingTurn(session, 'Explain the repo overview', (e) =>
      events.push(e)
    );

    expect(msg.content).toBe('Synthesized explanation after inspecting the Knowledge Map.');
    expect(msg.content).not.toBe('(No response text generated.)');
    expect(msg.toolActivities?.some((a) => a.toolName === 'query_knowledge_map')).toBe(true);
    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(events.some((e) => e.type === 'error')).toBe(false);
  });

  it('serializes concurrent turns on the same session so neither fails or produces empty text', async () => {
    process.env.MOCK_AGY_ORCH_MODE = 'concurrent-tools';
    const session = await createAgyTestSession();
    const events1: SSEEvent[] = [];
    const events2: SSEEvent[] = [];

    const [msg1, msg2] = await Promise.all([
      runOnboardingTurn(session, 'First concurrent question', (e) => events1.push(e)),
      runOnboardingTurn(session, 'Second concurrent question', (e) => events2.push(e)),
    ]);

    expect(msg1.content).toContain('Concurrent turn completed cleanly');
    expect(msg2.content).toContain('Concurrent turn completed cleanly');
    expect(
      session.messages.some((m) => m.content === '(No response text generated.)')
    ).toBe(false);
    expect(events1.some((e) => e.type === 'error')).toBe(false);
    expect(events2.some((e) => e.type === 'error')).toBe(false);
  });

  it('emits an error instead of saving "(No response text generated.)" when live model returns empty output', async () => {
    process.env.MOCK_AGY_ORCH_MODE = 'empty-success';
    const session = await createAgyTestSession();
    const initialMessagesCount = session.messages.length;
    const events: SSEEvent[] = [];

    await expect(
      runOnboardingTurn(session, 'Say something', (e) => events.push(e))
    ).rejects.toThrow('empty response');

    expect(events.some((e) => e.type === 'error')).toBe(true);
    expect(events.some((e) => e.type === 'done')).toBe(false);
    expect(session.messages.length).toBe(initialMessagesCount);
    expect(
      session.messages.some((m) => m.content === '(No response text generated.)')
    ).toBe(false);
  });
});
