import {
  ArrowUpRight,
  Compass,
  GitCompareArrows,
  HelpCircle,
  Lightbulb,
  MessageSquarePlus,
  Sparkles,
} from 'lucide-react';
import type { CheckInQuestion, SuggestedNextStep } from '../../shared/types';

interface LessonFooterProps {
  checkInQuestions?: CheckInQuestion[];
  suggestedNextSteps?: SuggestedNextStep[];
  topicTitle?: string;
  isLatest: boolean;
  disabled: boolean;
  onSelectStep: (prompt: string) => void;
  onDraftPrompt?: (draft: string) => void;
}

const KIND_LABELS: Record<SuggestedNextStep['kind'], string> = {
  deepen: 'Deepen',
  broaden: 'Broaden',
  revisit: 'Revisit',
  explore: 'Explore',
};

export function LessonFooter({
  checkInQuestions,
  suggestedNextSteps,
  topicTitle,
  isLatest,
  disabled,
  onSelectStep,
  onDraftPrompt,
}: LessonFooterProps) {
  const hasQuestions = Boolean(checkInQuestions && checkInQuestions.length > 0);
  const hasSteps = Boolean(suggestedNextSteps && suggestedNextSteps.length > 0);

  if (!hasQuestions && !hasSteps) return null;

  // Keep older turns visually calm and compact
  if (!isLatest) {
    const parts: string[] = [];
    if (hasQuestions) {
      parts.push(
        `${checkInQuestions!.length} check-in question${checkInQuestions!.length === 1 ? '' : 's'}`
      );
    }
    if (hasSteps) {
      parts.push(
        `${suggestedNextSteps!.length} suggested next step${suggestedNextSteps!.length === 1 ? '' : 's'}`
      );
    }
    return (
      <details className="lesson-footer-archived">
        <summary>{parts.join(' · ')}</summary>
        <div className="lesson-footer-archived-body">
          {hasQuestions && (
            <ol className="checkin-list compact">
              {checkInQuestions!.map((q) => (
                <li key={q.id}>{q.question}</li>
              ))}
            </ol>
          )}
          {hasSteps && (
            <div className="archived-step-chips">
              {suggestedNextSteps!.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  className="nudge-chip"
                  disabled={disabled}
                  onClick={() => onSelectStep(step.prompt)}
                >
                  {step.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </details>
    );
  }

  const topicLabel = topicTitle || 'this topic';

  return (
    <div className="lesson-footer">
      <div className="lesson-clarity-bar" aria-label="Quick clarity actions">
        <span className="lesson-clarity-label">Need another angle?</span>
        <button
          type="button"
          className="lesson-clarity-btn"
          disabled={disabled}
          onClick={() =>
            onSelectStep(
              `Explain "${topicLabel}" more simply using a clear everyday analogy and no heavy jargon.`
            )
          }
        >
          <Lightbulb size={12} />
          <span>Explain simpler</span>
        </button>
        <button
          type="button"
          className="lesson-clarity-btn"
          disabled={disabled}
          onClick={() =>
            onSelectStep(
              `Walk me through "${topicLabel}" with a concrete input → output example and interactive walkthrough.`
            )
          }
        >
          <Sparkles size={12} />
          <span>Concrete example</span>
        </button>
        <button
          type="button"
          className="lesson-clarity-btn"
          disabled={disabled}
          onClick={() =>
            onSelectStep(
              `Compare the design of "${topicLabel}" against the naive alternative—what breaks without this structure?`
            )
          }
        >
          <GitCompareArrows size={12} />
          <span>Compare alternatives</span>
        </button>
      </div>

      {hasQuestions && (
        <section className="checkin-card" aria-label="Optional quick check">
          <div className="checkin-header">
            <HelpCircle size={15} className="checkin-icon" />
            <span className="checkin-title">Quick check</span>
            <span className="checkin-subtitle">Optional · reply to calibrate next depth</span>
          </div>
          <ol className="checkin-list">
            {checkInQuestions!.slice(0, 3).map((q) => (
              <li key={q.id} className="checkin-item">
                <div className="checkin-item-row">
                  <span>{q.question}</span>
                  {q.focus && <span className="checkin-focus-tag">{q.focus}</span>}
                </div>
                <div className="checkin-item-actions">
                  {onDraftPrompt && (
                    <button
                      type="button"
                      className="checkin-action-btn"
                      disabled={disabled}
                      onClick={() =>
                        onDraftPrompt(`Re: ${q.focus || 'Quick check'} — `)
                      }
                    >
                      <MessageSquarePlus size={12} />
                      <span>Answer</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="checkin-action-btn is-help"
                    disabled={disabled}
                    onClick={() =>
                      onSelectStep(
                        `I'm not sure about this check-in question: "${q.question}" — can you break it down simply with an analogy and a concrete example from the repo?`
                      )
                    }
                  >
                    <Lightbulb size={12} />
                    <span>Not sure — explain</span>
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {hasSteps && (
        <section className="next-steps-section" aria-label="Suggested next steps">
          <div className="next-steps-header">
            <Compass size={14} />
            <span>Suggested next steps</span>
            <span className="next-steps-hint">or ask to learn any topic below</span>
          </div>
          <div className="suggested-steps-grid">
            {suggestedNextSteps!.slice(0, 3).map((step) => (
              <button
                key={step.id}
                type="button"
                className="next-step-card"
                disabled={disabled}
                onClick={() => onSelectStep(step.prompt)}
              >
                <div className="next-step-top">
                  <span className={`step-kind-badge kind-${step.kind}`}>
                    {KIND_LABELS[step.kind] || 'Explore'}
                  </span>
                  <ArrowUpRight size={14} className="next-step-arrow" />
                </div>
                <div className="next-step-title">{step.title}</div>
                <div className="next-step-rationale">{step.rationale}</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
