import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileCode,
  Layers,
  ListChecks,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import type { CodePeekTarget, VisualArtifact } from '../../shared/types';
import { tokenizeCodeLine } from '../utils/codeSyntaxHighlight';

type WalkthroughVisual = Extract<VisualArtifact, { kind: 'walkthrough' }>;

export interface WalkthroughCardProps {
  visual: WalkthroughVisual;
  onOpenCodePeek?: (target: CodePeekTarget) => void;
  onAskPrompt?: (prompt: string) => void;
}

export function WalkthroughCard({
  visual,
  onOpenCodePeek,
  onAskPrompt,
}: WalkthroughCardProps) {
  const steps = visual.steps ?? [];
  const [activeIndex, setActiveIndex] = useState(0);
  const [showAll, setShowAll] = useState(false);

  if (steps.length === 0) return null;

  const safeIndex = Math.min(Math.max(activeIndex, 0), steps.length - 1);
  const visibleSteps = showAll ? steps : [steps[safeIndex]];

  function openStepFile(step: WalkthroughVisual['steps'][number]) {
    if (!step.filePath || !onOpenCodePeek) return;
    const highlightStart = step.startLine ?? 1;
    const highlightEnd = step.endLine ?? highlightStart;
    onOpenCodePeek({
      kind: 'file',
      path: step.filePath,
      startLine: Math.max(1, highlightStart - 8),
      endLine: highlightEnd + 16,
      highlightStart,
      highlightEnd,
      symbol: step.symbol,
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    if (showAll) return;
    if (e.key === 'ArrowRight' && safeIndex < steps.length - 1) {
      e.preventDefault();
      setActiveIndex(safeIndex + 1);
    } else if (e.key === 'ArrowLeft' && safeIndex > 0) {
      e.preventDefault();
      setActiveIndex(safeIndex - 1);
    }
  }

  return (
    <figure
      className="visual-card walkthrough-card"
      style={{ margin: 0 }}
      onKeyDown={handleKeyDown}
    >
      <div className="visual-card-header">
        <div className="visual-card-title-group">
          <span className="visual-kind-badge kind-walkthrough">Walkthrough</span>
          <span className="visual-card-title" title={visual.title}>
            {visual.title}
          </span>
        </div>

        <div className="visual-card-actions">
          <button
            type="button"
            className={`visual-action-btn ${showAll ? 'is-active' : ''}`}
            onClick={() => setShowAll((prev) => !prev)}
            title={showAll ? 'Switch to focused step-by-step view' : 'Expand all steps at once'}
          >
            {showAll ? <Layers size={13} /> : <ListChecks size={13} />}
            <span>{showAll ? 'Step-by-step' : 'All steps'}</span>
          </button>
        </div>
      </div>

      {visual.scenario && (
        <div className="walkthrough-scenario-bar">
          <span className="walkthrough-scenario-label">Scenario</span>
          <span className="walkthrough-scenario-text">{visual.scenario}</span>
        </div>
      )}

      {!showAll && steps.length > 1 && (
        <div className="walkthrough-stepper" role="tablist" aria-label="Walkthrough steps">
          {steps.map((step, idx) => {
            const isActive = idx === safeIndex;
            const isVisited = idx < safeIndex;
            return (
              <button
                key={`${step.stepNumber}-${step.title}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`walkthrough-step-pill${isActive ? ' is-active' : ''}${isVisited ? ' is-visited' : ''}`}
                onClick={() => setActiveIndex(idx)}
                title={`Step ${step.stepNumber}: ${step.title}`}
              >
                <span className="walkthrough-step-num">{step.stepNumber}</span>
                <span className="walkthrough-step-pill-title">{step.title}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="walkthrough-steps-body">
        {visibleSteps.map((step) => {
          const codeLines = step.codeSnippet ? step.codeSnippet.split('\n') : [];
          const baseLine = step.startLine ?? 1;

          return (
            <div key={`${step.stepNumber}-${step.title}`} className="walkthrough-step-panel">
              <div className="walkthrough-step-heading">
                <span className="walkthrough-step-badge">Step {step.stepNumber}</span>
                <h4 className="walkthrough-step-title">{step.title}</h4>
              </div>

              <p className="walkthrough-step-summary">{step.summary}</p>

              {(step.stateBefore || step.stateAfter) && (
                <div className="walkthrough-state-flow">
                  {step.stateBefore && (
                    <div className="walkthrough-state-box is-before">
                      <span className="walkthrough-state-label">Before</span>
                      <span className="walkthrough-state-val">{step.stateBefore}</span>
                    </div>
                  )}
                  {step.stateBefore && step.stateAfter && (
                    <ArrowRight size={14} className="walkthrough-state-arrow" aria-hidden="true" />
                  )}
                  {step.stateAfter && (
                    <div className="walkthrough-state-box is-after">
                      <span className="walkthrough-state-label">After</span>
                      <span className="walkthrough-state-val">{step.stateAfter}</span>
                    </div>
                  )}
                </div>
              )}

              {step.codeSnippet && codeLines.length > 0 && (
                <div className="walkthrough-code-frame">
                  <div className="walkthrough-code-header">
                    {step.filePath ? (
                      onOpenCodePeek ? (
                        <button
                          type="button"
                          className="inline-citation-chip"
                          onClick={() => openStepFile(step)}
                          title="Open this grounded slice in Read-Only Code Peek"
                        >
                          <FileCode size={12} className="inline-citation-icon" aria-hidden="true" />
                          <span>
                            {step.filePath}
                            {step.startLine
                              ? `:L${step.startLine}${step.endLine && step.endLine !== step.startLine ? `–${step.endLine}` : ''}`
                              : ''}
                          </span>
                        </button>
                      ) : (
                        <span className="walkthrough-file-label">
                          {step.filePath}
                          {step.startLine ? `:L${step.startLine}` : ''}
                        </span>
                      )
                    ) : (
                      <span className="walkthrough-file-label">{step.language || 'code'}</span>
                    )}

                    {step.symbol && (
                      <span className="walkthrough-symbol-pill">{step.symbol}</span>
                    )}
                  </div>

                  <div className="walkthrough-code-lines">
                    {codeLines.map((lineText, idx) => {
                      const tokens = tokenizeCodeLine(lineText, step.language);
                      return (
                        <div key={idx} className="walkthrough-code-line">
                          <span className="walkthrough-line-num">{baseLine + idx}</span>
                          <code className="walkthrough-line-code">
                            {tokens.length > 0
                              ? tokens.map((tok, tIdx) => (
                                  <span
                                    key={tIdx}
                                    className={tok.type === 'plain' ? undefined : `tok-${tok.type}`}
                                  >
                                    {tok.value}
                                  </span>
                                ))
                              : ' '}
                          </code>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {step.whyItMatters && (
                <div className="walkthrough-why-note">
                  <strong>Why this matters:</strong> {step.whyItMatters}
                </div>
              )}

              {onAskPrompt && (
                <div className="walkthrough-step-ask-row">
                  <button
                    type="button"
                    className="walkthrough-ask-btn"
                    onClick={() =>
                      onAskPrompt(
                        `Walk me deeper through Step ${step.stepNumber} ("${step.title}"${step.filePath ? ` in \`${step.filePath}\`` : ''}) — why is it structured this way and what edge cases exist here?`
                      )
                    }
                  >
                    <Sparkles size={12} />
                    <span>Explain this step deeper</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!showAll && steps.length > 1 && (
        <div className="walkthrough-footer">
          <button
            type="button"
            className="walkthrough-nav-btn"
            disabled={safeIndex === 0}
            onClick={() => setActiveIndex(Math.max(0, safeIndex - 1))}
          >
            <ChevronLeft size={14} />
            <span>Previous</span>
          </button>

          <span className="walkthrough-step-counter">
            Step {safeIndex + 1} of {steps.length}
          </span>

          <button
            type="button"
            className="walkthrough-nav-btn"
            disabled={safeIndex >= steps.length - 1}
            onClick={() => setActiveIndex(Math.min(steps.length - 1, safeIndex + 1))}
          >
            <span>Next</span>
            <ChevronRight size={14} />
          </button>
        </div>
      )}

      {visual.caption && <figcaption className="visual-card-caption">{visual.caption}</figcaption>}
    </figure>
  );
}
