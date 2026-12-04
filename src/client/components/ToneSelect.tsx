import { ChevronDown, MessageCircle } from 'lucide-react';
import { DEFAULT_TONE, isConversationTone, TONE_OPTIONS } from '../../shared/types';
import type { ConversationTone } from '../../shared/types';

interface ToneSelectProps {
  tone: ConversationTone;
  disabled?: boolean;
  onChange: (tone: ConversationTone) => void;
}

export function ToneSelect({ tone, disabled = false, onChange }: ToneSelectProps) {
  const current =
    TONE_OPTIONS.find((opt) => opt.value === tone) ??
    TONE_OPTIONS.find((opt) => opt.value === DEFAULT_TONE)!;

  return (
    <label
      className={`tone-select ${disabled ? 'is-disabled' : ''}`}
      title={`Conversation tone: ${current.label} — ${current.description}`}
    >
      <MessageCircle size={13} aria-hidden="true" className="tone-select-icon" />
      <span className="tone-select-value" aria-hidden="true">
        {current.label}
      </span>
      <select
        className="tone-select-input"
        aria-label="Conversation tone"
        value={tone}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.value;
          if (isConversationTone(next) && next !== tone) {
            onChange(next);
          }
        }}
      >
        {TONE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value} title={opt.description}>
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown size={12} aria-hidden="true" className="tone-select-chevron" />
    </label>
  );
}
