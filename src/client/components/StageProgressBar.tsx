import { FolderGit2, Lock, Plus, Settings2 } from 'lucide-react';
import type {
  ConversationTone,
  SessionPublicState,
} from '../../shared/types';
import type { ThemeMode } from '../utils/theme';
import { ThemeToggleButton } from './ThemeToggleButton';
import { ToneSelect } from './ToneSelect';

interface StageProgressBarProps {
  session: SessionPublicState;
  disabled: boolean;
  visibleTopicTitle: string;
  onOpenSettings: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onChangeTone?: (tone: ConversationTone) => void;
  onResetSession: () => void;
}

export function StageProgressBar({
  session,
  disabled,
  visibleTopicTitle,
  onOpenSettings,
  theme = 'light',
  onToggleTheme,
  onChangeTone,
  onResetSession,
}: StageProgressBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand-mark">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="brand-blueprint-mark"
          >
            <rect x="2" y="2" width="20" height="20" rx="5" stroke="currentColor" strokeWidth="1.75" />
            <path
              d="M8 16.5V7.5M8 12.5C8 9.75 11.25 9 16 9"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            <circle cx="8" cy="16.5" r="1.75" fill="currentColor" />
            <circle cx="8" cy="7.5" r="1.75" fill="currentColor" />
            <circle cx="16" cy="9" r="2" fill="var(--success)" />
          </svg>
          <span>Scavenger</span>
        </div>

        <span className="topbar-divider" aria-hidden="true">/</span>

        <div className="topbar-repo" title={`${session.repoPath} (Read-only enforced)`}>
          <Lock size={13} className="readonly-icon" />
          <FolderGit2 size={14} />
          <span className="repo-pill-name">{session.repoName}</span>
        </div>
      </div>

      <div className="topbar-topic" aria-label="Visible subject" title={visibleTopicTitle}>
        <span className="topbar-topic-title">{visibleTopicTitle}</span>
      </div>

      <div className="topbar-right">
        {onChangeTone && (
          <ToneSelect tone={session.tone} disabled={disabled} onChange={onChangeTone} />
        )}

        {onToggleTheme && (
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
        )}

        <button
          type="button"
          className="icon-button"
          onClick={onOpenSettings}
          title="Provider & safety settings"
          aria-label="Provider & safety settings"
        >
          <Settings2 size={17} />
        </button>

        <button
          type="button"
          className="icon-button"
          onClick={onResetSession}
          title="Onboard another repository"
          aria-label="Onboard another repository"
        >
          <Plus size={18} />
        </button>
      </div>
    </header>
  );
}
