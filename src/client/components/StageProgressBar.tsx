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
          <span className="brand-dot" />
          <span>Scavenger</span>
        </div>

        <div className="repo-pill" title={`${session.repoPath} (Read-only enforced)`}>
          <Lock size={12} className="readonly-icon" />
          <FolderGit2 size={13} />
          <span className="repo-pill-name">{session.repoName}</span>
        </div>
      </div>

      <div className="topbar-topic" aria-label="Visible subject" title={visibleTopicTitle}>
        <span className="topbar-topic-label">Subject</span>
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
