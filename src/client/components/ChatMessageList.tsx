import { ArrowDown } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ONBOARDING_STAGES } from '../../shared/types';
import type {
  ChatMessage,
  CodePeekTarget,
  RepoGlossaryTerm,
  ToolActivity,
  VisualArtifact,
} from '../../shared/types';
import { extractInlineVisualIds } from '../utils/highlightMarkdown';
import { ConceptVisualCard } from './ConceptVisualCard';
import { DiagramCard } from './DiagramCard';
import { LessonFooter } from './LessonFooter';
import { MarkdownRenderer } from './MarkdownRenderer';
import { SelectionAskPopover } from './SelectionAskPopover';
import { ToolActivityPill } from './ToolActivityPill';
import { WalkthroughCard } from './WalkthroughCard';

export const SCROLL_BOTTOM_THRESHOLD_PX = 24;

export interface ScrollMetrics {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

export function hasUnseenContentBelow(
  metrics: ScrollMetrics,
  thresholdPx: number = SCROLL_BOTTOM_THRESHOLD_PX
): boolean {
  if (metrics.scrollHeight <= 0 || metrics.clientHeight <= 0) {
    return false;
  }
  const distanceFromBottom = metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight;
  return distanceFromBottom > thresholdPx;
}

export function visibleSubject(
  subjects: { title: string; top: number; bottom: number }[],
  viewportTop: number,
  viewportBottom: number
): string | null {
  const midpoint = (viewportTop + viewportBottom) / 2;
  let closest: string | null = null;
  let closestDistance = Infinity;
  for (const subject of subjects) {
    const distance = Math.max(subject.top - midpoint, midpoint - subject.bottom, 0);
    if (distance < closestDistance) {
      closest = subject.title;
      closestDistance = distance;
    }
  }
  return closest;
}

interface ChatMessageListProps {
  sessionId?: string;
  messages: ChatMessage[];
  activeTopicTitle: string;
  streamingText: string;
  streamingActivities: ToolActivity[];
  streamingVisuals: VisualArtifact[];
  isStreaming: boolean;
  onSelectPrompt: (prompt: string) => void;
  onDraftPrompt?: (draft: string) => void;
  onOpenCodePeek?: (target: CodePeekTarget) => void;
  knownFiles?: string[];
  knownModules?: string[];
  glossary?: RepoGlossaryTerm[];
  initialHasMoreBelow?: boolean;
  onVisibleTopicChange?: (title: string | null) => void;
}

export function ChatMessageList({
  sessionId = 'session',
  messages,
  activeTopicTitle,
  streamingText,
  streamingActivities,
  streamingVisuals,
  isStreaming,
  onSelectPrompt,
  onDraftPrompt,
  onOpenCodePeek,
  knownFiles,
  knownModules,
  glossary,
  initialHasMoreBelow = false,
  onVisibleTopicChange,
}: ChatMessageListProps) {
  const scrollContainerRef = useRef<HTMLElement>(null);
  const streamContentRef = useRef<HTMLDivElement>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState<boolean>(initialHasMoreBelow);

  const updateScrollCue = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setHasMoreBelow(
      hasUnseenContentBelow({
        scrollTop: el.scrollTop,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
      })
    );
    if (onVisibleTopicChange) {
      const viewport = el.getBoundingClientRect();
      const subjects = Array.from(el.querySelectorAll<HTMLElement>('[data-subject-title]')).map((subject) => {
        const bounds = subject.getBoundingClientRect();
        return { title: subject.dataset.subjectTitle || '', top: bounds.top, bottom: bounds.bottom };
      });
      onVisibleTopicChange(visibleSubject(subjects, viewport.top, viewport.bottom));
    }
  }, [onVisibleTopicChange]);

  const scrollCueTrigger = `${messages.length}:${streamingText.length}:${streamingVisuals.length}:${streamingActivities.length}:${isStreaming ? 1 : 0}:${activeTopicTitle ?? ''}`;

  useEffect(() => {
    if (scrollCueTrigger.length > 0) {
      updateScrollCue();
    }
  }, [updateScrollCue, scrollCueTrigger]);

  useEffect(() => {
    const scrollEl = scrollContainerRef.current;
    const streamEl = streamContentRef.current;
    if (!scrollEl) return;

    updateScrollCue();
    window.addEventListener('resize', updateScrollCue);

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        updateScrollCue();
      });
      observer.observe(scrollEl);
      if (streamEl) {
        observer.observe(streamEl);
      }
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', updateScrollCue);
      };
    }

    return () => {
      window.removeEventListener('resize', updateScrollCue);
    };
  }, [updateScrollCue]);

  const handleScrollToBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, []);

  return (
    <div className="chat-scroll-region">
      <main
        ref={scrollContainerRef}
        className="chat-scroll"
        onScroll={updateScrollCue}
      >
        <div ref={streamContentRef} className="chat-stream">
          {messages.map((msg, idx) => {
            const isLatestAssistant =
              msg.role === 'assistant' && idx === messages.length - 1 && !isStreaming;
            const label = msg.topicTitle || ONBOARDING_STAGES[msg.stage]?.title || 'Lesson';
            const msgVisuals = msg.visuals ?? [];
            const inlineIds = new Set(extractInlineVisualIds(msg.content));
            const topVisuals = msgVisuals.filter((v) => !inlineIds.has(v.id));
            const visualsById =
              msgVisuals.length > 0 ? new Map(msgVisuals.map((v) => [v.id, v])) : undefined;

            return (
              <div key={msg.id} className={`msg-row ${msg.role}`}>
                {msg.role === 'user' ? (
                  <div className="user-bubble">{msg.content}</div>
                ) : (
                  <article className="assistant-turn" data-subject-title={label}>
                    <div className="assistant-header">
                      <span className="assistant-avatar" aria-hidden="true">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M6 19V5M6 12C6 8.5 10 7.5 17 7.5"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                          />
                          <circle cx="6" cy="19" r="2.2" fill="currentColor" />
                          <circle cx="17" cy="7.5" r="2.4" fill="currentColor" />
                        </svg>
                      </span>
                      <span>{label}</span>
                    </div>

                    {msg.toolActivities && msg.toolActivities.length > 0 && (
                      <ToolActivityPill
                        activities={msg.toolActivities}
                        onOpenCodePeek={onOpenCodePeek}
                      />
                    )}

                    {topVisuals.length > 0 && (
                      <VisualStack
                        visuals={topVisuals}
                        knownFiles={knownFiles}
                        knownModules={knownModules}
                        onOpenCodePeek={onOpenCodePeek}
                        onAskPrompt={onSelectPrompt}
                      />
                    )}

                    <MarkdownRenderer
                      content={msg.content}
                      turnKey={`${sessionId}:turn-${idx}`}
                      onOpenCodePeek={onOpenCodePeek}
                      knownFiles={knownFiles}
                      knownModules={knownModules}
                      visualsById={visualsById}
                      glossary={glossary}
                      onAskPrompt={onSelectPrompt}
                    />

                    <LessonFooter
                      checkInQuestions={msg.checkInQuestions}
                      suggestedNextSteps={msg.suggestedNextSteps}
                      topicTitle={label}
                      isLatest={isLatestAssistant}
                      disabled={isStreaming}
                      onSelectStep={onSelectPrompt}
                      onDraftPrompt={onDraftPrompt}
                    />
                  </article>
                )}
              </div>
            );
          })}

          {isStreaming && (() => {
            const inlineStreamingIds = new Set(extractInlineVisualIds(streamingText));
            const topStreamingVisuals = streamingVisuals.filter((v) => !inlineStreamingIds.has(v.id));
            const streamingVisualsById =
              streamingVisuals.length > 0
                ? new Map(streamingVisuals.map((v) => [v.id, v]))
                : undefined;
            return (
              <div className="msg-row assistant">
                <article className="assistant-turn" data-subject-title={activeTopicTitle || 'Analyzing repository…'}>
                  <div className="assistant-header">
                    <span className="assistant-avatar" aria-hidden="true">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
                        <path
                          d="M6 19V5M6 12C6 8.5 10 7.5 17 7.5"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                        />
                        <circle cx="6" cy="19" r="2.2" fill="currentColor" />
                        <circle cx="17" cy="7.5" r="2.4" fill="currentColor" />
                      </svg>
                    </span>
                    <span>{activeTopicTitle || 'Analyzing repository…'}</span>
                  </div>

                  {streamingActivities.length > 0 && (
                    <ToolActivityPill
                      activities={streamingActivities}
                      onOpenCodePeek={onOpenCodePeek}
                    />
                  )}

                  {topStreamingVisuals.length > 0 && (
                    <VisualStack
                      visuals={topStreamingVisuals}
                      knownFiles={knownFiles}
                      knownModules={knownModules}
                      onOpenCodePeek={onOpenCodePeek}
                      onAskPrompt={onSelectPrompt}
                    />
                  )}

                  {streamingText ? (
                    <MarkdownRenderer
                      content={streamingText}
                      isStreaming
                      turnKey={`${sessionId}:turn-${messages.length}`}
                      onOpenCodePeek={onOpenCodePeek}
                      knownFiles={knownFiles}
                      knownModules={knownModules}
                      visualsById={streamingVisualsById}
                      glossary={glossary}
                      onAskPrompt={onSelectPrompt}
                    />
                  ) : (
                    <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                      Preparing grounded response<span className="streaming-cursor" />
                    </div>
                  )}
                </article>
              </div>
            );
          })()}
        </div>
      </main>

      <SelectionAskPopover
        activeTopicTitle={activeTopicTitle}
        disabled={isStreaming}
        onSelectPrompt={onSelectPrompt}
      />

      {hasMoreBelow && (
        <div className="scroll-down-cue-anchor">
          <button
            type="button"
            className={`scroll-down-cue${isStreaming ? ' is-streaming' : ''}`}
            onClick={handleScrollToBottom}
            aria-label={
              isStreaming
                ? 'New output below — scroll down to view'
                : 'More content below — scroll down to view'
            }
            title="Scroll to bottom"
          >
            <ArrowDown size={16} className="scroll-down-cue-icon" aria-hidden="true" />
            <span className="scroll-down-cue-label">
              {isStreaming ? 'New output below' : 'More content below'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function VisualStack({
  visuals,
  knownFiles,
  knownModules,
  onOpenCodePeek,
  onAskPrompt,
}: {
  visuals: VisualArtifact[];
  knownFiles?: string[];
  knownModules?: string[];
  onOpenCodePeek?: (target: CodePeekTarget) => void;
  onAskPrompt?: (prompt: string) => void;
}) {
  return (
    <div className="visuals-stack">
      {visuals.map((visual) => {
        if (visual.kind === 'mermaid') {
          return (
            <DiagramCard
              key={visual.id}
              format="mermaid"
              title={visual.title}
              caption={visual.caption}
              source={visual.source}
              knownFiles={knownFiles}
              knownModules={knownModules}
              onOpenCodePeek={onOpenCodePeek}
              onAskPrompt={onAskPrompt}
            />
          );
        }
        if (visual.kind === 'd2') {
          return (
            <DiagramCard
              key={visual.id}
              format="d2"
              title={visual.title}
              caption={visual.caption}
              source={visual.source}
              preRenderedSvg={visual.svgMarkup}
              preRenderError={visual.renderError}
              knownFiles={knownFiles}
              knownModules={knownModules}
              onOpenCodePeek={onOpenCodePeek}
              onAskPrompt={onAskPrompt}
            />
          );
        }
        if (visual.kind === 'walkthrough') {
          return (
            <WalkthroughCard
              key={visual.id}
              visual={visual}
              onOpenCodePeek={onOpenCodePeek}
              onAskPrompt={onAskPrompt}
            />
          );
        }
        return <ConceptVisualCard key={visual.id} visual={visual} />;
      })}
    </div>
  );
}
