import {
  Check,
  Copy,
  Download,
  FileCode,
  ImageDown,
  Maximize2,
  PenTool,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CodePeekTarget } from '../../shared/types';
import { renderD2Diagram } from '../api/client';
import { parseCodeCitation } from '../utils/citationParser';
import {
  downloadSvgAsPng,
  downloadSvgMarkup,
  prepareSvgForLightbox,
  renderMermaidSvg,
} from '../utils/mermaidTheme';
import type { MermaidLook } from '../utils/mermaidTheme';
import { getDocumentTheme, THEME_CHANGE_EVENT } from '../utils/theme';
import type { ThemeMode } from '../utils/theme';
import { SafeSvg } from './SafeSvg';
import { VisualLightbox } from './VisualLightbox';

export interface DiagramCardProps {
  format: 'mermaid' | 'd2';
  title: string;
  caption?: string;
  source: string;
  preRenderedSvg?: string;
  preRenderError?: string;
  knownFiles?: string[];
  knownModules?: string[];
  onOpenCodePeek?: (target: CodePeekTarget) => void;
  onAskPrompt?: (prompt: string) => void;
}

export function DiagramCard({
  format,
  title,
  caption,
  source,
  preRenderedSvg,
  preRenderError,
  knownFiles,
  knownModules,
  onOpenCodePeek,
  onAskPrompt,
}: DiagramCardProps) {
  const [look, setLook] = useState<MermaidLook>('classic');
  const [theme, setTheme] = useState<ThemeMode>(() => getDocumentTheme());
  const [svg, setSvg] = useState<string | null>(preRenderedSvg ?? null);
  const [error, setError] = useState<string | null>(preRenderError ?? null);
  const [loading, setLoading] = useState<boolean>(!preRenderedSvg && !preRenderError);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedNode, setSelectedNode] = useState<{
    label: string;
    fileTarget: CodePeekTarget | null;
    matchedModule: string | null;
  } | null>(null);

  useEffect(() => {
    function handleThemeChange(e: Event) {
      const custom = e as CustomEvent<ThemeMode>;
      setTheme(custom.detail ?? getDocumentTheme());
    }
    window.addEventListener(THEME_CHANGE_EVENT, handleThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, handleThemeChange);
  }, []);

  useEffect(() => {
    if (format === 'd2' && (preRenderedSvg || preRenderError)) {
      setSvg(preRenderedSvg ?? null);
      setError(preRenderError ?? null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    async function render() {
      try {
        if (format === 'mermaid') {
          const renderedSvg = await renderMermaidSvg(source, look, theme);
          if (!cancelled) {
            setSvg(renderedSvg);
            setLoading(false);
          }
        } else {
          const res = await renderD2Diagram(source);
          if (!cancelled) {
            if (res.ok && res.svg) {
              setSvg(res.svg);
            } else {
              setError(res.error || 'D2 renderer is unavailable on this machine.');
            }
            setLoading(false);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to render diagram visually.');
          setLoading(false);
        }
      }
    }

    void render();
    return () => {
      cancelled = true;
    };
  }, [format, source, look, theme, preRenderedSvg, preRenderError]);

  async function handleCopySource() {
    try {
      await navigator.clipboard.writeText(source);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  }

  const isInteractive = Boolean(onOpenCodePeek || onAskPrompt);

  function handleDiagramClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!isInteractive) return;
    const targetEl = e.target as Element | null;
    if (!targetEl) return;
    const nodeEl = targetEl.closest('.node, .actor, .cluster-label');
    if (!nodeEl) return;

    const rawLabel = (nodeEl.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!rawLabel || rawLabel.length > 120) return;

    let fileTarget = parseCodeCitation(rawLabel, { knownFiles });
    if (!fileTarget) {
      const tokens = rawLabel.split(/[\s(),;]+/).filter(Boolean);
      for (const tok of tokens) {
        const parsed = parseCodeCitation(tok, { knownFiles });
        if (parsed) {
          fileTarget = parsed;
          break;
        }
      }
    }

    const lowerLabel = rawLabel.toLowerCase();
    const matchedModule =
      knownModules?.find(
        (m) => lowerLabel.includes(m.toLowerCase()) || m.toLowerCase() === lowerLabel
      ) ?? null;

    setSelectedNode({
      label: rawLabel,
      fileTarget,
      matchedModule,
    });
  }

  const badgeLabel = format === 'mermaid' ? 'Diagram' : 'D2';
  const badgeClass = format === 'mermaid' ? 'kind-mermaid' : 'kind-d2';
  const lightboxSvg = useMemo(
    () => (expanded && svg ? prepareSvgForLightbox(svg) : null),
    [expanded, svg]
  );

  return (
    <>
      <figure className="visual-card" style={{ margin: 0 }}>
        <div className="visual-card-header">
          <div className="visual-card-title-group">
            <span className={`visual-kind-badge ${badgeClass}`}>{badgeLabel}</span>
            <span className="visual-card-title" title={title}>
              {title}
            </span>
          </div>

          <div className="visual-card-actions">
            {format === 'mermaid' && svg && (
              <button
                type="button"
                className={`visual-action-btn ${look === 'handDrawn' ? 'is-active' : ''}`}
                onClick={() => setLook((prev) => (prev === 'classic' ? 'handDrawn' : 'classic'))}
                title={
                  look === 'handDrawn'
                    ? 'Switch to crisp architectural vector style'
                    : 'Switch to whiteboard sketch style'
                }
              >
                {look === 'handDrawn' ? <Sparkles size={13} /> : <PenTool size={13} />}
                <span>{look === 'handDrawn' ? 'Clean' : 'Sketch'}</span>
              </button>
            )}

            <button
              type="button"
              className="visual-action-btn"
              onClick={() => void handleCopySource()}
              title="Copy diagram source"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? 'Copied' : 'Source'}</span>
            </button>

            {svg && (
              <>
                <button
                  type="button"
                  className="visual-action-btn"
                  onClick={() => downloadSvgMarkup(svg, title)}
                  title="Download SVG"
                >
                  <Download size={13} />
                  <span>SVG</span>
                </button>
                <button
                  type="button"
                  className="visual-action-btn"
                  onClick={() => void downloadSvgAsPng(svg, title)}
                  title="Download 2x PNG"
                >
                  <ImageDown size={13} />
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  className="visual-action-btn"
                  onClick={() => setExpanded(true)}
                  title="Expand diagram with zoom & pan"
                >
                  <Maximize2 size={13} />
                  <span>Expand</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="visual-card-body diagram-canvas">
          {loading && !svg ? (
            <div className="visual-skeleton" aria-label="Rendering diagram">
              <div className="visual-skeleton-row">
                <div className="visual-skeleton-box" />
                <div className="visual-skeleton-line" />
                <div className="visual-skeleton-box wide" />
                <div className="visual-skeleton-line" />
                <div className="visual-skeleton-box" />
              </div>
              <span className="visual-skeleton-label">Rendering diagram…</span>
            </div>
          ) : svg ? (
            <SafeSvg
              className={`visual-svg-host diagram-svg-host ${loading ? 'is-refreshing' : ''}${isInteractive ? ' is-interactive' : ''}`}
              onClick={handleDiagramClick}
              markup={svg}
              allowSafeHtmlLabels={format === 'mermaid'}
            />
          ) : (
            <div className="visual-fallback-box">
              <p className="visual-fallback-note">
                <strong>Visual fallback:</strong> Could not render this {format.toUpperCase()} diagram
                directly ({error || 'renderer unavailable'}).
              </p>
              <details className="visual-source-details">
                <summary>Inspect diagram source</summary>
                <pre>
                  <code>{source}</code>
                </pre>
              </details>
            </div>
          )}
        </div>

        {selectedNode && (
          <div className="diagram-node-bar" role="region" aria-label="Selected diagram node">
            <span className="diagram-node-label" title={selectedNode.label}>
              {selectedNode.label}
            </span>
            <div className="diagram-node-actions">
              {selectedNode.fileTarget && onOpenCodePeek && (
                <button
                  type="button"
                  className="diagram-node-btn is-primary"
                  onClick={() => onOpenCodePeek(selectedNode.fileTarget!)}
                >
                  <FileCode size={12} />
                  <span>Peek file</span>
                </button>
              )}
              {onAskPrompt && (
                <button
                  type="button"
                  className="diagram-node-btn"
                  onClick={() => {
                    const targetDesc = selectedNode.matchedModule
                      ? `the \`${selectedNode.matchedModule}\` module ("${selectedNode.label}")`
                      : `"${selectedNode.label}"`;
                    onAskPrompt(
                      `Explain ${targetDesc} from the "${title}" diagram: what problem does it solve and how does it interact with its neighbors?`
                    );
                    setSelectedNode(null);
                  }}
                >
                  <Sparkles size={12} />
                  <span>Explain this</span>
                </button>
              )}
              <button
                type="button"
                className="diagram-node-close"
                onClick={() => setSelectedNode(null)}
                aria-label="Dismiss node selection"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        {caption && <figcaption className="visual-card-caption">{caption}</figcaption>}
      </figure>

      {expanded && svg && lightboxSvg && (
        <VisualLightbox
          title={title}
          badge={badgeLabel}
          badgeClass={badgeClass}
          caption={caption}
          canvasStyle="diagram"
          onDownloadSecondary={() => downloadSvgMarkup(svg, title)}
          downloadSecondaryLabel="SVG"
          onDownloadPrimary={() => void downloadSvgAsPng(svg, title)}
          downloadPrimaryLabel="PNG"
          onClose={() => setExpanded(false)}
        >
          <SafeSvg
            className="lightbox-svg-inner"
            markup={lightboxSvg}
            allowSafeHtmlLabels={format === 'mermaid'}
          />
        </VisualLightbox>
      )}
    </>
  );
}
