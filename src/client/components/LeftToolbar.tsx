import {
  Activity,
  BookOpen,
  Check,
  ChevronRight,
  Database,
  Download,
  FileCode2,
  FileText,
  Map as MapIcon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  ExplanationStyle,
  HandbookExportFormat,
  LearningTopic,
  RepoProgressSummary,
  SessionPublicState,
  TopicMastery,
  UserLevel,
} from '../../shared/types';

export interface LeftToolbarProps {
  session: SessionPublicState;
  disabled: boolean;
  refreshingKnowledge?: boolean;
  exportingHandbook?: boolean;
  currentRepoProgress?: RepoProgressSummary;
  totalSessionsCount?: number;
  onSelectTopic: (topic: LearningTopic) => void;
  onSelectModule?: (moduleId: string) => void;
  onRefreshKnowledge?: () => void;
  onOpenGraphStudio?: () => void;
  onExportHandbook?: (format: HandbookExportFormat) => void;
  onChangeLevel: (level: UserLevel) => void;
  onChangeExplanationStyle?: (style: ExplanationStyle) => void;
  onOpenProgressModal?: () => void;
}

export const LEVEL_OPTIONS: Array<{
  value: UserLevel;
  label: string;
  shortBadge: string;
  desc: string;
}> = [
  {
    value: 'uncalibrated',
    label: 'Auto',
    shortBadge: 'Auto',
    desc: 'Adapt automatically from your questions & replies',
  },
  {
    value: 'foundational',
    label: 'Foundational',
    shortBadge: 'Fnd',
    desc: 'Mental models, plain terms, gentle code refs',
  },
  {
    value: 'intermediate',
    label: 'Intermediate',
    shortBadge: 'Int',
    desc: 'Balanced architecture, contracts & entry points',
  },
  {
    value: 'advanced',
    label: 'Advanced',
    shortBadge: 'Adv',
    desc: 'Staff-level trade-offs, invariants & internals',
  },
];

export const STYLE_OPTIONS: Array<{
  value: ExplanationStyle;
  label: string;
  desc: string;
}> = [
  {
    value: 'balanced',
    label: 'Balanced',
    desc: 'Intuition, example, visual & subtle invariants',
  },
  {
    value: 'visual-first',
    label: 'Visual-First',
    desc: 'Lead with diagrams & concise spatial narration',
  },
  {
    value: 'example-driven',
    label: 'Examples & Traces',
    desc: 'Concrete inputs & interactive code walkthroughs first',
  },
  {
    value: 'architecture-first',
    label: 'Architecture & Contracts',
    desc: 'Boundaries, design contrasts & failure modes',
  },
];

const MASTERY_LABELS: Record<TopicMastery, string> = {
  unexplored: 'New',
  introduced: 'Introduced',
  developing: 'Developing',
  solid: 'Solid',
};

export function formatDepthLabel(level: UserLevel): string {
  const found = LEVEL_OPTIONS.find((opt) => opt.value === level);
  return found ? found.label : 'Auto';
}

export function LeftToolbar({
  session,
  disabled,
  refreshingKnowledge = false,
  exportingHandbook = false,
  currentRepoProgress,
  totalSessionsCount = 1,
  onSelectTopic,
  onSelectModule,
  onRefreshKnowledge,
  onOpenGraphStudio,
  onExportHandbook,
  onChangeLevel,
  onChangeExplanationStyle,
  onOpenProgressModal,
}: LeftToolbarProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [levelOpen, setLevelOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const hoverTimeoutRef = useRef<number | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const levelRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      const target = e.target as Node;
      if (mapRef.current && !mapRef.current.contains(target)) {
        setMapOpen(false);
      }
      if (levelRef.current && !levelRef.current.contains(target)) {
        setLevelOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(target)) {
        setExportOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current !== null) {
        window.clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, []);

  function handleMouseEnter() {
    if (hoverTimeoutRef.current !== null) {
      window.clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setIsHovered(true);
  }

  function handleMouseLeave() {
    if (hoverTimeoutRef.current !== null) {
      window.clearTimeout(hoverTimeoutRef.current);
    }
    hoverTimeoutRef.current = window.setTimeout(() => {
      setIsHovered(false);
    }, 150);
  }

  const isExpanded = isHovered || isPinned || mapOpen || levelOpen || exportOpen;

  const learning = session.learning;
  const pillarTopics = learning.topics.filter((t) => t.kind === 'pillar');
  const customTopics = learning.topics.filter((t) => t.kind === 'custom');
  const exploredCount = learning.topics.filter((t) => t.mastery !== 'unexplored').length;
  const kb = session.knowledgeStatus;
  const kbModules = kb?.modules ?? [];

  const currentLevel = session.diagnostic.inferredLevel;
  const currentLevelOption =
    LEVEL_OPTIONS.find((opt) => opt.value === currentLevel) ?? LEVEL_OPTIONS[0];
  const currentStyle: ExplanationStyle = session.diagnostic.explanationStyle ?? 'balanced';
  const currentStyleOption =
    STYLE_OPTIONS.find((opt) => opt.value === currentStyle) ?? STYLE_OPTIONS[0];
  const progressValueText = currentRepoProgress
    ? `${currentRepoProgress.progressPercent}%`
    : `${exploredCount}/${learning.topics.length}`;

  return (
    <aside
      className={`left-toolbar ${isExpanded ? 'is-expanded' : 'is-collapsed'}`}
      aria-label="Session tools and calibration"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="left-toolbar-items">
        {onRefreshKnowledge && (
          <button
            type="button"
            className={`left-toolbar-btn kb-refresh-chip ${kb?.isStale ? 'is-stale' : ''}`}
            disabled={disabled || refreshingKnowledge}
            onClick={onRefreshKnowledge}
            title={
              kb?.stats
                ? `Repo Knowledge Base: ${kb.stats.indexedFiles} files, ${kb.stats.totalModules} modules, ${kb.stats.totalSymbols} symbols${kb.headCommit ? ` @ ${kb.headCommit.slice(0, 7)}` : ''} — Click to refresh`
                : 'Refresh Repository Knowledge Base'
            }
          >
            <span className="left-toolbar-icon-wrap">
              <RefreshCw size={16} className={refreshingKnowledge ? 'spin-icon' : ''} />
              {kb?.isStale && <span className="left-toolbar-status-dot is-stale" />}
            </span>
            <span className="left-toolbar-copy">
              <span className="left-toolbar-label">
                {refreshingKnowledge
                  ? 'Refreshing KB…'
                  : kb?.stats
                    ? `KB · ${kb.stats.totalModules} mod`
                    : 'Refresh KB'}
              </span>
              <span className="left-toolbar-sub">
                {kb?.stats ? `${kb.stats.indexedFiles} files indexed` : 'Re-scan repo'}
              </span>
            </span>
          </button>
        )}

        <div className="left-toolbar-menu-wrap" ref={mapRef}>
          <button
            type="button"
            className={`left-toolbar-btn ${mapOpen ? 'is-active' : ''}`}
            onClick={() => {
              setMapOpen((v) => !v);
              setLevelOpen(false);
              setExportOpen(false);
            }}
            title="View your Knowledge Map & scanned repository modules"
            aria-expanded={mapOpen}
          >
            <span className="left-toolbar-icon-wrap">
              <MapIcon size={16} />
              <span className="left-toolbar-mini-badge">{exploredCount}</span>
            </span>
            <span className="left-toolbar-copy">
              <span className="left-toolbar-label">Map · {exploredCount}</span>
              <span className="left-toolbar-sub">
                {learning.topics.length} topics{kbModules.length > 0 ? ` · ${kbModules.length} mod` : ''}
              </span>
            </span>
            <ChevronRight size={14} className="left-toolbar-chevron" />
          </button>

          {mapOpen && (
            <div className="knowledge-popover left-toolbar-popover">
              <div className="knowledge-popover-header">
                <div className="level-popover-title" style={{ padding: 0 }}>
                  Knowledge Map
                </div>
                <span className="knowledge-active-label">
                  Active: <strong>{learning.activeTopicTitle}</strong>
                </span>
                {learning.lastAssessmentSummary && (
                  <p className="knowledge-summary-note">{learning.lastAssessmentSummary}</p>
                )}
              </div>

              {kb?.stats && (
                <div className="kb-popover-banner">
                  <div className="kb-popover-top">
                    <span className="kb-popover-badge">
                      <Database size={11} />
                      <span>
                        Repo Index · {kb.stats.indexedFiles} files · {kb.stats.totalSymbols} symbols
                      </span>
                    </span>
                    {onRefreshKnowledge && (
                      <button
                        type="button"
                        className="kb-inline-refresh-btn"
                        disabled={disabled || refreshingKnowledge}
                        onClick={() => onRefreshKnowledge()}
                        title="Re-scan repository and refresh Knowledge Base"
                      >
                        <RefreshCw size={11} className={refreshingKnowledge ? 'spin-icon' : ''} />
                        <span>{refreshingKnowledge ? 'Scanning…' : 'Refresh'}</span>
                      </button>
                    )}
                  </div>
                  <div className="kb-popover-meta">
                    {kb.headCommit ? `HEAD @ ${kb.headCommit.slice(0, 7)}` : 'Working tree'}
                    {kb.lastRefreshTrigger === 'git-pull-auto'
                      ? ' · Auto-updated on git pull'
                      : kb.lastRefreshTrigger === 'cached'
                        ? ' · Cached'
                        : ' · Fresh scan'}
                  </div>
                </div>
              )}

              <div className="knowledge-section">
                <div className="knowledge-section-label">Core Repository Pillars</div>
                {pillarTopics.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    disabled={disabled}
                    className={`topic-row ${topic.id === learning.activeTopicId ? 'active' : ''}`}
                    onClick={() => {
                      onSelectTopic(topic);
                      setMapOpen(false);
                    }}
                  >
                    <span className="topic-row-title">{topic.title}</span>
                    <span className={`mastery-pill mastery-${topic.mastery}`}>
                      {MASTERY_LABELS[topic.mastery]}
                    </span>
                  </button>
                ))}
              </div>

              <div className="knowledge-section">
                <div className="knowledge-section-label">
                  Custom Topics ({customTopics.length})
                </div>
                {customTopics.length === 0 ? (
                  <p className="knowledge-empty">
                    Ask to learn any module, file, or concept and it will appear here.
                  </p>
                ) : (
                  customTopics.map((topic) => (
                    <button
                      key={topic.id}
                      type="button"
                      disabled={disabled}
                      className={`topic-row ${topic.id === learning.activeTopicId ? 'active' : ''}`}
                      onClick={() => {
                        onSelectTopic(topic);
                        setMapOpen(false);
                      }}
                    >
                      <span className="topic-row-title">{topic.title}</span>
                      <span className={`mastery-pill mastery-${topic.mastery}`}>
                        {MASTERY_LABELS[topic.mastery]}
                      </span>
                    </button>
                  ))
                )}
              </div>

              {kbModules.length > 0 && (
                <div className="knowledge-section">
                  <div className="knowledge-section-label">
                    Scanned Repo Modules ({kbModules.length})
                  </div>
                  {onOpenGraphStudio && (
                    <button
                      type="button"
                      className="kb-open-graph-btn"
                      onClick={() => {
                        setMapOpen(false);
                        onOpenGraphStudio();
                      }}
                    >
                      <Network size={13} />
                      <span>Open Interactive Architecture Graph Studio</span>
                    </button>
                  )}
                  {kbModules.slice(0, 10).map((mod) => (
                    <button
                      key={mod.id}
                      type="button"
                      disabled={disabled}
                      className="topic-row"
                      title={mod.role}
                      onClick={() => {
                        onSelectModule?.(mod.id);
                        setMapOpen(false);
                      }}
                    >
                      <span className="topic-row-title">{mod.id}</span>
                      <span className="mastery-pill mastery-unexplored">
                        {mod.layer} · {mod.fileCount}f
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {onOpenGraphStudio && (
          <button
            type="button"
            className="left-toolbar-btn"
            onClick={() => {
              setMapOpen(false);
              setLevelOpen(false);
              setExportOpen(false);
              onOpenGraphStudio();
            }}
            title="Open Interactive Architecture & Dependency Graph Studio (Blast Radius, Core Flows, Mastery Overlay)"
          >
            <span className="left-toolbar-icon-wrap">
              <Network size={16} />
              {kbModules.length > 0 && (
                <span className="left-toolbar-mini-badge">{kbModules.length}</span>
              )}
            </span>
            <span className="left-toolbar-copy">
              <span className="left-toolbar-label">
                Graph Studio
              </span>
              <span className="left-toolbar-sub">
                Blast radius & flows
              </span>
            </span>
          </button>
        )}

        {onOpenProgressModal && (
          <button
            type="button"
            className="left-toolbar-btn"
            onClick={onOpenProgressModal}
            title="Monitor progress across sessions, switch sessions, or resume previous onboarding"
          >
            <span className="left-toolbar-icon-wrap">
              <Activity size={16} />
              <span className="left-toolbar-mini-badge">{progressValueText}</span>
            </span>
            <span className="left-toolbar-copy">
              <span className="left-toolbar-label">
                Progress · {progressValueText}
              </span>
              <span className="left-toolbar-sub">
                {totalSessionsCount > 1
                  ? `${totalSessionsCount} sessions recorded`
                  : 'Sessions & mastery'}
              </span>
            </span>
          </button>
        )}

        <div className="left-toolbar-menu-wrap" ref={levelRef}>
          <button
            type="button"
            className={`left-toolbar-btn ${levelOpen ? 'is-active' : ''}`}
            onClick={() => {
              setLevelOpen((v) => !v);
              setMapOpen(false);
              setExportOpen(false);
            }}
            title="Recalibrate explanation depth"
            aria-expanded={levelOpen}
          >
            <span className="left-toolbar-icon-wrap">
              <SlidersHorizontal size={16} />
              <span className="left-toolbar-mini-badge">{currentLevelOption.shortBadge}</span>
            </span>
            <span className="left-toolbar-copy">
              <span className="left-toolbar-label">
                Depth: {currentLevelOption.label}
              </span>
              <span className="left-toolbar-sub">{currentStyleOption.label} style</span>
            </span>
            <ChevronRight size={14} className="left-toolbar-chevron" />
          </button>

          {levelOpen && (
            <div className="level-popover left-toolbar-popover">
              <div className="level-popover-title">Explanation Depth</div>
              {LEVEL_OPTIONS.map((opt) => {
                const isSelected = currentLevel === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`level-option ${isSelected ? 'selected' : ''}`}
                    onClick={() => {
                      onChangeLevel(opt.value);
                      setLevelOpen(false);
                    }}
                  >
                    <div className="level-option-top">
                      <span className="level-option-name">{opt.label}</span>
                      {isSelected && <Check size={13} className="level-option-check" />}
                    </div>
                    <span className="level-option-desc">{opt.desc}</span>
                  </button>
                );
              })}

              {onChangeExplanationStyle && (
                <>
                  <div className="level-popover-divider" />
                  <div className="level-popover-title">Explanation Style</div>
                  {STYLE_OPTIONS.map((opt) => {
                    const isSelected = currentStyle === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        className={`level-option ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          onChangeExplanationStyle(opt.value);
                          setLevelOpen(false);
                        }}
                      >
                        <div className="level-option-top">
                          <span className="level-option-name">{opt.label}</span>
                          {isSelected && <Check size={13} className="level-option-check" />}
                        </div>
                        <span className="level-option-desc">{opt.desc}</span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>

        {onExportHandbook && (
          <div className="left-toolbar-menu-wrap" ref={exportRef}>
            <button
              type="button"
              className={`left-toolbar-btn ${exportOpen ? 'is-active' : ''}`}
              disabled={exportingHandbook}
              onClick={() => {
                setExportOpen((v) => !v);
                setMapOpen(false);
                setLevelOpen(false);
              }}
              title="Export 1-Click Onboarding Handbook (Self-Contained HTML or Markdown Study Guide)"
              aria-expanded={exportOpen}
            >
              <span className="left-toolbar-icon-wrap">
                <BookOpen size={16} />
              </span>
              <span className="left-toolbar-copy">
                <span className="left-toolbar-label">
                  {exportingHandbook ? 'Exporting…' : 'Handbook'}
                </span>
                <span className="left-toolbar-sub">Export HTML / MD guide</span>
              </span>
              <ChevronRight size={14} className="left-toolbar-chevron" />
            </button>

            {exportOpen && (
              <div className="level-popover left-toolbar-popover export-handbook-popover">
                <div className="level-popover-title">Export Onboarding Handbook</div>
                <button
                  type="button"
                  className="level-option"
                  disabled={exportingHandbook}
                  onClick={() => {
                    onExportHandbook('html');
                    setExportOpen(false);
                  }}
                >
                  <div className="level-option-top">
                    <span className="level-option-name" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <FileCode2 size={13} />
                      <span>Self-Contained HTML Handbook (.html)</span>
                    </span>
                    <Download size={13} className="level-option-check" />
                  </div>
                  <span className="level-option-desc">
                    Interactive single-file guide with sidebar TOC, Light/Dark mode, diagrams & highlights
                  </span>
                </button>
                <button
                  type="button"
                  className="level-option"
                  disabled={exportingHandbook}
                  onClick={() => {
                    onExportHandbook('md');
                    setExportOpen(false);
                  }}
                >
                  <div className="level-option-top">
                    <span className="level-option-name" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <FileText size={13} />
                      <span>Markdown Study Guide (.md)</span>
                    </span>
                    <Download size={13} className="level-option-check" />
                  </div>
                  <span className="level-option-desc">
                    GitHub-Flavored Markdown with Mermaid diagrams, module tables & lesson takeaways
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="left-toolbar-footer">
        <button
          type="button"
          className={`left-toolbar-pin-btn ${isPinned ? 'is-pinned' : ''}`}
          onClick={() => setIsPinned((v) => !v)}
          title={isPinned ? 'Unpin toolbar (auto-collapse on mouse leave)' : 'Pin toolbar open'}
          aria-label={isPinned ? 'Unpin toolbar' : 'Pin toolbar open'}
        >
          <span className="left-toolbar-icon-wrap">
            {isPinned ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
          </span>
          <span className="left-toolbar-copy">
            <span className="left-toolbar-sub">
              {isPinned ? 'Pinned open' : 'Auto-collapse'}
            </span>
          </span>
        </button>
      </div>
    </aside>
  );
}
