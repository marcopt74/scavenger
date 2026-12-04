import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  FolderGit2,
  FolderOpen,
  GitBranch,
  History,
  Layers,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { ONBOARDING_STAGES } from '../../shared/types';
import type {
  HealthInfo,
  ProviderSelection,
  RepoProgressSummary,
  ScanPhase,
  SessionSummary,
  TopicMastery,
} from '../../shared/types';
import type { ThemeMode } from '../utils/theme';
import { FileExplorerModal } from './FileExplorerModal';
import { formatRelativeTime } from './SessionsProgressModal';
import { ThemeToggleButton } from './ThemeToggleButton';

export interface ScanProgressState {
  phase: ScanPhase;
  message: string;
  percent: number;
  filesProcessed?: number;
  totalFiles?: number;
}

interface RepoWelcomeProps {
  health: HealthInfo | null;
  provider: ProviderSelection;
  loading: boolean;
  restoringSession?: boolean;
  scanProgress?: ScanProgressState | null;
  error: string | null;
  sessions?: SessionSummary[];
  repoProgress?: RepoProgressSummary[];
  onStartSession: (repoPath: string, options?: { startFresh?: boolean }) => void;
  onResumeSession?: (sessionId: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  onOpenProgressModal?: () => void;
  onOpenSettings: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

const MASTERY_LABELS: Record<TopicMastery, string> = {
  unexplored: 'New',
  introduced: 'Introduced',
  developing: 'Developing',
  solid: 'Solid',
};

const SCAN_STEPS: Array<{ id: ScanPhase; label: string }> = [
  { id: 'recon', label: 'Root reconnaissance and git HEAD inspection' },
  { id: 'indexing', label: 'Indexing files, exported symbols, and imports' },
  { id: 'dependencies', label: 'Mapping cross-module dependencies and flows' },
  { id: 'synthesis', label: 'Synthesizing architecture Knowledge Map' },
  { id: 'saving', label: 'Caching Knowledge Map locally' },
];

function BrandBlueprintMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="brand-blueprint-mark"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M8 16.5V7.5M8 12.5C8 9.75 11.25 9 16 9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="8" cy="16.5" r="1.75" fill="currentColor" />
      <circle cx="8" cy="7.5" r="1.75" fill="currentColor" />
      <circle cx="16" cy="9" r="2" fill="var(--success)" />
    </svg>
  );
}

export function RepoWelcome({
  health,
  provider,
  loading,
  restoringSession = false,
  scanProgress,
  error,
  sessions = [],
  repoProgress = [],
  onStartSession,
  onResumeSession,
  onDeleteSession,
  onOpenProgressModal,
  onOpenSettings,
  theme = 'light',
  onToggleTheme,
}: RepoWelcomeProps) {
  const [repoPath, setRepoPath] = useState('');
  const [explorerOpen, setExplorerOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!repoPath.trim() || loading) return;
    onStartSession(repoPath.trim());
  }

  const hasConfiguredExternalProvider = Boolean(
    health &&
      (health.configuredProviders.agy ||
        health.configuredProviders.copilot ||
        health.configuredProviders.google ||
        health.configuredProviders.openai ||
        health.configuredProviders.anthropic ||
        health.configuredProviders['openai-compatible'])
  );

  const providerSummary =
    provider.provider === 'demo' && !hasConfiguredExternalProvider
      ? 'Demo mode'
      : provider.model
        ? `${provider.provider} · ${provider.model}`
        : provider.provider;

  const averageMastery =
    repoProgress.length > 0
      ? Math.round(
          repoProgress.reduce((acc, repo) => acc + repo.progressPercent, 0) / repoProgress.length
        )
      : 0;

  const headerBar = (
    <header className="welcome-header">
      <div className="welcome-header-inner">
        <div className="welcome-brand">
          <BrandBlueprintMark />
          <span className="welcome-brand-name">Scavenger</span>
        </div>

        <nav className="welcome-nav-actions" aria-label="Workspace controls">
          <button
            type="button"
            className="welcome-nav-btn"
            onClick={onOpenSettings}
            title="Configure LLM provider, models, and safety settings"
          >
            <Settings2 size={15} />
            <span className="welcome-nav-provider">{providerSummary}</span>
          </button>

          {sessions.length > 0 && onOpenProgressModal && (
            <button
              type="button"
              className="welcome-nav-btn"
              onClick={onOpenProgressModal}
            >
              <History size={15} />
              <span>Sessions ({sessions.length})</span>
            </button>
          )}

          {onToggleTheme && (
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
          )}
        </nav>
      </div>
    </header>
  );

  if (restoringSession) {
    return (
      <div className="welcome-container">
        {headerBar}
        <div className="welcome-restoring-wrap">
          <div className="scan-progress-card" role="status" aria-live="polite">
            <div className="scan-progress-header">
              <div className="scan-progress-title-row">
                <Loader2 size={16} className="spin-icon" />
                <span className="scan-progress-title">
                  Restoring your active onboarding session…
                </span>
              </div>
            </div>
            <div className="scan-progress-message">
              Reloading conversation history, calibrated depth, and Knowledge Map progress.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="welcome-container">
      {headerBar}

      <main className="welcome-workspace">
        <div className="welcome-main-col">
          <section className="welcome-intake" aria-label="Open repository">
            <h1 className="welcome-title">Map any local codebase from the root up.</h1>

            <p className="welcome-subtitle">
              Scan modules, symbols, and dependencies into a local Knowledge Map, then explore
              architecture and runtime flows with live diagrams.
            </p>

            <form className="repo-form" onSubmit={handleSubmit}>
              <FolderGit2 size={18} className="repo-form-icon" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                className="repo-input"
                value={repoPath}
                onChange={(e) => setRepoPath(e.target.value)}
                placeholder="/path/to/local/repository"
                aria-label="Local repository path"
                disabled={loading}
                autoFocus
              />
              <button
                type="button"
                className="repo-browse-btn"
                disabled={loading}
                onClick={() => setExplorerOpen(true)}
                title="Browse folders on disk"
                aria-label="Browse folders on disk"
              >
                <FolderOpen size={15} />
                <span>Browse</span>
              </button>
              <button
                type="submit"
                className="primary-pill-btn"
                disabled={loading || !repoPath.trim()}
              >
                <span>{loading ? 'Scanning repo…' : 'Start onboarding'}</span>
                <ArrowRight size={15} />
              </button>
            </form>

            <div className="welcome-quick-row">
              {health?.suggestedRepoPath && (
                <button
                  type="button"
                  className="welcome-inline-action"
                  disabled={loading}
                  onClick={() => {
                    setRepoPath(health.suggestedRepoPath);
                    onStartSession(health.suggestedRepoPath);
                  }}
                >
                  <FolderOpen size={14} />
                  <span>Inspect current workspace</span>
                </button>
              )}

              <span className="welcome-readonly-note">
                <Lock size={14} className="readonly-icon" aria-hidden="true" />
                <span>Read-only workspace: local files and git state are never modified.</span>
              </span>
            </div>

            {error && <div className="error-banner">{error}</div>}
          </section>

          {loading && scanProgress && (
            <div className="scan-progress-card" role="status" aria-live="polite">
              <div className="scan-progress-header">
                <div className="scan-progress-title-row">
                  <Loader2 size={15} className="spin-icon" />
                  <span className="scan-progress-title">
                    Building pre-onboarding repository Knowledge Map
                  </span>
                </div>
                <span className="scan-progress-percent">
                  {Math.min(100, Math.max(5, scanProgress.percent))}%
                </span>
              </div>
              <div className="scan-progress-bar-track">
                <div
                  className="scan-progress-bar-fill"
                  style={{ width: `${Math.min(100, Math.max(5, scanProgress.percent))}%` }}
                />
              </div>
              <div className="scan-progress-message">{scanProgress.message}</div>
              <div className="scan-steps-list">
                {SCAN_STEPS.map((step, idx) => {
                  const currentIdx = SCAN_STEPS.findIndex(
                    (s) =>
                      s.id ===
                      (scanProgress.phase === 'incremental-diff' ? 'indexing' : scanProgress.phase)
                  );
                  const isDone = currentIdx > idx || scanProgress.percent >= 100;
                  const isCurrent = currentIdx === idx && scanProgress.percent < 100;
                  return (
                    <div
                      key={step.id}
                      className={`scan-step-row ${isDone ? 'done' : isCurrent ? 'active' : ''}`}
                    >
                      {isDone ? <CheckCircle2 size={14} /> : <span className="scan-step-dot" />}
                      <span>{step.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {repoProgress.length > 0 && (
            <section
              className="welcome-sessions-section"
              aria-label="Tracked repositories and recent sessions"
            >
              <div className="welcome-sessions-header">
                <h2 className="welcome-section-heading">Tracked repositories</h2>
                {onOpenProgressModal && (
                  <button
                    type="button"
                    className="welcome-text-link"
                    onClick={onOpenProgressModal}
                  >
                    <span>View all sessions ({sessions.length})</span>
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>

              <div className="repo-ledger">
                {repoProgress.slice(0, 3).map((repo) => {
                  const metaParts = [
                    `${repo.sessionCount} ${repo.sessionCount === 1 ? 'session' : 'sessions'}`,
                  ];
                  if (repo.inferredLevel !== 'uncalibrated') {
                    metaParts.push(capitalizeLabel(repo.inferredLevel));
                  }
                  metaParts.push(`${repo.exploredTopicsCount}/${repo.totalTopicsCount} topics`);
                  metaParts.push(`${repo.observedFilesCount} files`);
                  metaParts.push(`Updated ${formatRelativeTime(repo.lastUpdatedAt)}`);

                  return (
                    <div key={repo.repoPath} className="repo-ledger-row">
                      <div className="repo-ledger-top">
                        <div className="repo-ledger-identity">
                          <div className="repo-ledger-name-line">
                            <FolderGit2 size={15} className="readonly-icon" aria-hidden="true" />
                            <span className="repo-progress-name">{repo.repoName}</span>
                          </div>
                          <span className="repo-progress-path" title={repo.repoPath}>
                            {repo.repoPath}
                          </span>
                        </div>

                        <div className="repo-progress-pct-box">
                          <span className="repo-progress-pct-value">{repo.progressPercent}%</span>
                          <span className="repo-progress-pct-label">Mastery</span>
                        </div>
                      </div>

                      <div className="repo-progress-bar-track">
                        <div
                          className="repo-progress-bar-fill"
                          style={{ width: `${Math.max(4, repo.progressPercent)}%` }}
                        />
                      </div>

                      <div className="repo-pillar-strip">
                        {ONBOARDING_STAGES.map((stage) => {
                          const mastery = repo.pillarMasteries[stage.pillarId] ?? 'unexplored';
                          return (
                            <span
                              key={stage.pillarId}
                              className={`repo-pillar-item mastery-${mastery}`}
                              title={`${stage.title}: ${MASTERY_LABELS[mastery]}`}
                            >
                              <span className={`mastery-indicator mastery-${mastery}`}>
                                {mastery === 'solid' ? <Check size={9} strokeWidth={3} /> : null}
                              </span>
                              <span className="repo-pillar-item-name">{stage.shortLabel}</span>
                            </span>
                          );
                        })}
                      </div>

                      <div className="repo-ledger-footer">
                        <span className="repo-ledger-meta">{metaParts.join(' · ')}</span>

                        <div className="repo-progress-actions">
                          {onResumeSession && (
                            <button
                              type="button"
                              className="primary-pill-btn compact"
                              disabled={loading}
                              onClick={() => onResumeSession(repo.lastSessionId)}
                            >
                              <Play size={12} />
                              <span>Resume</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="ledger-secondary-btn"
                            disabled={loading}
                            title="Start a new session carrying over your prior topic mastery and calibration"
                            onClick={() => onStartSession(repo.repoPath, { startFresh: false })}
                          >
                            <Plus size={13} />
                            <span>New session</span>
                          </button>
                          <button
                            type="button"
                            className="ledger-secondary-btn"
                            disabled={loading}
                            title="Start a fresh onboarding session from scratch"
                            onClick={() => onStartSession(repo.repoPath, { startFresh: true })}
                          >
                            <RotateCcw size={12} />
                            <span>Start fresh</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {sessions.length > 1 && (
                <div className="welcome-recent-sessions">
                  <h3 className="welcome-subsection-heading">Recent sessions</h3>
                  <div className="welcome-recent-sessions-list">
                    {sessions.slice(0, 4).map((sess) => {
                      const stageMeta =
                        ONBOARDING_STAGES[sess.currentStage] ?? ONBOARDING_STAGES[0];
                      return (
                        <div key={sess.id} className="welcome-session-row">
                          <div className="welcome-session-info">
                            <span className="welcome-session-repo">{sess.repoName}</span>
                            <span className="welcome-session-stage">
                              Stage {sess.currentStage} · {stageMeta.shortLabel}
                            </span>
                            <span className="welcome-session-topic">{sess.activeTopicTitle}</span>
                          </div>
                          <div className="welcome-session-meta">
                            <span>
                              <MessageSquare size={12} />
                              {sess.messageCount}
                            </span>
                            <span>
                              <Clock size={12} />
                              {formatRelativeTime(sess.updatedAt)}
                            </span>
                            {onResumeSession && (
                              <button
                                type="button"
                                className="ledger-secondary-btn"
                                disabled={loading}
                                onClick={() => onResumeSession(sess.id)}
                              >
                                <span>Resume</span>
                                <ArrowRight size={12} />
                              </button>
                            )}
                            {onDeleteSession && (
                              <button
                                type="button"
                                className="icon-button danger-hover"
                                disabled={loading}
                                title="Delete session"
                                aria-label={`Delete session ${sess.id}`}
                                onClick={() => onDeleteSession(sess.id)}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="welcome-side-col" aria-label="Workspace overview">
          {repoProgress.length > 0 ? (
            <div className="welcome-side-section">
              <h2 className="welcome-section-heading">Workspace summary</h2>

              <dl className="workspace-summary-ledger">
                <div className="workspace-summary-row">
                  <dt>Tracked repositories</dt>
                  <dd>{repoProgress.length}</dd>
                </div>
                <div className="workspace-summary-row">
                  <dt>Saved sessions</dt>
                  <dd>{sessions.length}</dd>
                </div>
                <div className="workspace-summary-row">
                  <dt>Average mastery</dt>
                  <dd>{averageMastery}%</dd>
                </div>
                <div className="workspace-summary-row">
                  <dt>Active model</dt>
                  <dd className="workspace-summary-provider">
                    <span>{providerSummary}</span>
                    <button
                      type="button"
                      className="welcome-inline-configure"
                      onClick={onOpenSettings}
                    >
                      Configure
                    </button>
                  </dd>
                </div>
              </dl>

              <p className="workspace-side-note">
                Knowledge maps and session histories stay under local owner-only storage and are
                never written inside target repositories.
              </p>
            </div>
          ) : (
            <div className="welcome-side-section">
              <h2 className="welcome-section-heading">How Scavenger works</h2>

              <div className="welcome-side-list">
                <div className="welcome-side-item">
                  <Layers size={16} className="welcome-side-icon" aria-hidden="true" />
                  <div className="welcome-side-copy">
                    <h3 className="guarantee-title">Root-up repository scan</h3>
                    <p className="guarantee-text">
                      Indexes files, exported symbols, and cross-module imports before your first
                      question, then maps purpose, architecture, flows, and git history.
                    </p>
                  </div>
                </div>

                <div className="welcome-side-item">
                  <GitBranch size={16} className="welcome-side-icon" aria-hidden="true" />
                  <div className="welcome-side-copy">
                    <h3 className="guarantee-title">Live diagrams and code peek</h3>
                    <p className="guarantee-text">
                      Architecture graphs and runtime flows render as interactive SVGs alongside
                      line-level source inspection and git blame.
                    </p>
                  </div>
                </div>

                <div className="welcome-side-item">
                  <ShieldCheck size={16} className="welcome-side-icon" aria-hidden="true" />
                  <div className="welcome-side-copy">
                    <h3 className="guarantee-title">Read-only by construction</h3>
                    <p className="guarantee-text">
                      Canonical path confinement and lock-free read-only git allowlists prevent any
                      modification to your local repository.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </aside>
      </main>

      {explorerOpen && (
        <FileExplorerModal
          initialPath={repoPath.trim() || undefined}
          onSelect={(selectedPath) => {
            setRepoPath(selectedPath);
            setExplorerOpen(false);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          onClose={() => setExplorerOpen(false)}
        />
      )}
    </div>
  );
}

function capitalizeLabel(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}
