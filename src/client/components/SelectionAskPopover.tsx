import { Lightbulb, Network, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface SelectionAskPopoverProps {
  activeTopicTitle: string;
  disabled: boolean;
  onSelectPrompt: (prompt: string) => void;
}

interface SelectionState {
  text: string;
  top: number;
  left: number;
}

export function SelectionAskPopover({
  activeTopicTitle,
  disabled,
  onSelectPrompt,
}: SelectionAskPopoverProps) {
  const [selectionState, setSelectionState] = useState<SelectionState | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const clearSelectionState = useCallback(() => {
    setSelectionState(null);
  }, []);

  useEffect(() => {
    if (disabled) {
      setSelectionState(null);
      return;
    }

    function updateFromSelection() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setSelectionState(null);
        return;
      }

      const rawText = sel.toString().replace(/\s+/g, ' ').trim();
      if (rawText.length < 4 || rawText.length > 240) {
        setSelectionState(null);
        return;
      }

      const anchorEl =
        sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
      const focusEl =
        sel.focusNode instanceof Element ? sel.focusNode : sel.focusNode?.parentElement;

      if (!anchorEl || !focusEl) {
        setSelectionState(null);
        return;
      }

      const anchorProse = anchorEl.closest('.assistant-turn .prose');
      const focusProse = focusEl.closest('.assistant-turn .prose');
      if (!anchorProse || !focusProse || anchorProse !== focusProse) {
        setSelectionState(null);
        return;
      }

      // Avoid showing over interactive buttons or inputs
      if (anchorEl.closest('button, input, textarea, summary')) {
        setSelectionState(null);
        return;
      }

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setSelectionState(null);
        return;
      }

      const centerX = rect.left + rect.width / 2;
      const clampedLeft = Math.min(Math.max(centerX, 150), window.innerWidth - 150);
      const top = Math.max(54, rect.top - 46);

      setSelectionState({
        text: rawText,
        top,
        left: clampedLeft,
      });
    }

    function handleMouseDown(e: MouseEvent) {
      if (popoverRef.current && popoverRef.current.contains(e.target as Node)) {
        return;
      }
      setSelectionState(null);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSelectionState(null);
      }
    }

    function handleScroll() {
      setSelectionState(null);
    }

    document.addEventListener('mouseup', updateFromSelection);
    document.addEventListener('keyup', updateFromSelection);
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('mouseup', updateFromSelection);
      document.removeEventListener('keyup', updateFromSelection);
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [disabled]);

  if (!selectionState || disabled) {
    return null;
  }

  function triggerPrompt(prompt: string) {
    window.getSelection()?.removeAllRanges();
    clearSelectionState();
    onSelectPrompt(prompt);
  }

  const quote = selectionState.text;
  const topicCtx = activeTopicTitle ? ` in "${activeTopicTitle}"` : '';

  return (
    <div
      ref={popoverRef}
      className="selection-ask-popover"
      style={{ top: `${selectionState.top}px`, left: `${selectionState.left}px` }}
      role="toolbar"
      aria-label="Clarify selected explanation"
    >
      <button
        type="button"
        className="selection-ask-btn"
        onClick={() =>
          triggerPrompt(
            `Regarding${topicCtx}, explain this part much more simply with an everyday analogy: "${quote}"`
          )
        }
        title="Re-explain the selected phrase simply"
      >
        <Lightbulb size={12} />
        <span>Simpler</span>
      </button>

      <button
        type="button"
        className="selection-ask-btn"
        onClick={() =>
          triggerPrompt(
            `Give me a concrete input → output example from this repository illustrating: "${quote}"`
          )
        }
        title="Show a concrete repo example"
      >
        <Sparkles size={12} />
        <span>Example</span>
      </button>

      <button
        type="button"
        className="selection-ask-btn"
        onClick={() =>
          triggerPrompt(
            `Draw a focused diagram or step-by-step walkthrough specifically clarifying: "${quote}"`
          )
        }
        title="Visualize this part as a diagram or walkthrough"
      >
        <Network size={12} />
        <span>Visualize</span>
      </button>
    </div>
  );
}
