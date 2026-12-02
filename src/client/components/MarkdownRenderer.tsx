import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  Compass,
  Copy,
  FileCode,
  GitCommitHorizontal,
  Lightbulb,
  Sparkles,
  Terminal,
} from 'lucide-react';
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { CodePeekTarget, RepoGlossaryTerm, VisualArtifact } from '../../shared/types';
import { parseCodeCitation } from '../utils/citationParser';
import { normalizeCodeLanguage, tokenizeCodeLine } from '../utils/codeSyntaxHighlight';
import {
  classifyCalloutLabel,
  createRemarkGlossary,
  remarkHighlighter,
  splitMarkdownByVisualAnchors,
} from '../utils/highlightMarkdown';
import type { SemanticCalloutKind } from '../utils/highlightMarkdown';
import { ConceptVisualCard } from './ConceptVisualCard';
import { DiagramCard } from './DiagramCard';
import { WalkthroughCard } from './WalkthroughCard';

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
  onOpenCodePeek?: (target: CodePeekTarget) => void;
  knownFiles?: string[];
  knownModules?: string[];
  visualsById?: Map<string, VisualArtifact>;
  glossary?: RepoGlossaryTerm[];
  onAskPrompt?: (prompt: string) => void;
}

const InsidePreContext = createContext<boolean>(false);

function extractPlainReactText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractPlainReactText).join('');
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode };
    return extractPlainReactText(props.children);
  }
  return '';
}

function detectCalloutFromBlockquote(children: ReactNode): {
  kind: SemanticCalloutKind;
  label: string;
} | null {
  const blocks = Children.toArray(children).filter(
    (c) => !(typeof c === 'string' && c.trim() === '')
  );
  const firstBlock = blocks[0];
  if (!isValidElement(firstBlock)) return null;

  const firstProps = firstBlock.props as { children?: ReactNode };
  const inlineChildren = Children.toArray(firstProps.children).filter(
    (c) => !(typeof c === 'string' && c.trim() === '')
  );
  const firstInline = inlineChildren[0];
  if (!isValidElement(firstInline) || firstInline.type !== 'strong') {
    return null;
  }

  const labelText = extractPlainReactText(firstInline).trim();
  const kind = classifyCalloutLabel(labelText);
  if (!kind) return null;
  return { kind, label: labelText.replace(/[:\s]+$/g, '') };
}

function renderCalloutIcon(kind: SemanticCalloutKind) {
  switch (kind) {
    case 'summary':
      return <Sparkles size={15} className="callout-icon" aria-hidden="true" />;
    case 'analogy':
      return <Lightbulb size={15} className="callout-icon" aria-hidden="true" />;
    case 'example':
      return <Terminal size={15} className="callout-icon" aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle size={15} className="callout-icon" aria-hidden="true" />;
    case 'takeaway':
      return <BookmarkCheck size={15} className="callout-icon" aria-hidden="true" />;
    case 'mentor':
    default:
      return <Compass size={15} className="callout-icon" aria-hidden="true" />;
  }
}

function CodeBlockWithCopy({
  language,
  rawCode,
  className,
}: {
  language: string;
  rawCode: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const normalizedLang = normalizeCodeLanguage(language);
  const lines = rawCode.split('\n');

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(rawCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div className="code-block-shell">
      <div className="code-block-header">
        <span className="code-block-lang">{normalizedLang}</span>
        <button
          type="button"
          className="code-copy-btn"
          onClick={() => void handleCopy()}
          title="Copy code block"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre>
        <code className={className}>
          {lines.map((line, idx) => {
            const tokens = tokenizeCodeLine(line, normalizedLang);
            return (
              <span key={idx}>
                {tokens.map((tok, tIdx) =>
                  tok.type === 'plain' ? (
                    tok.value
                  ) : (
                    <span key={tIdx} className={`tok-${tok.type}`}>
                      {tok.value}
                    </span>
                  )
                )}
                {idx < lines.length - 1 ? '\n' : ''}
              </span>
            );
          })}
        </code>
      </pre>
    </div>
  );
}

/**
 * Renders Markdown cleanly while intercepting any fenced `mermaid` or `d2` blocks
 * and displaying them visually as SVG DiagramCards rather than raw diagram syntax,
 * rendering `==...==` (plus smart fallback insights) with a realistic yellow highlighter effect,
 * styling semantic callouts, highlighting code blocks, annotating glossary terms,
 * placing `[[visual:id]]` anchors inline, and turning inline file/line/commit citations
 * into clickable Read-Only Code Peek chips.
 */
export function MarkdownRenderer({
  content,
  isStreaming = false,
  onOpenCodePeek,
  knownFiles,
  knownModules,
  visualsById,
  glossary,
  onAskPrompt,
}: MarkdownRendererProps) {
  const availableIds = useMemo(
    () => new Set(visualsById ? visualsById.keys() : []),
    [visualsById]
  );

  const segments = useMemo(
    () => splitMarkdownByVisualAnchors(content, availableIds),
    [content, availableIds]
  );

  const matchedGlossaryTerms = new Set<string>();
  const remarkPlugins = [
    remarkGfm,
    remarkHighlighter,
    ...(glossary && glossary.length > 0
      ? [createRemarkGlossary(glossary, matchedGlossaryTerms)]
      : []),
  ];

  const markdownComponents = useMemo(
    () => ({
      blockquote({ children }: { children?: ReactNode }) {
        const callout = detectCalloutFromBlockquote(children);
        if (!callout) {
          return <blockquote>{children}</blockquote>;
        }
        if (callout.kind === 'details') {
          return (
            <details className="callout-card callout-details">
              <summary className="callout-details-summary">
                <Compass size={14} className="callout-icon" aria-hidden="true" />
                <span>{callout.label || 'Under the hood'}</span>
              </summary>
              <div className="callout-details-body">{children}</div>
            </details>
          );
        }
        return (
          <blockquote className={`callout-card callout-${callout.kind}`}>
            <div className="callout-layout">
              <span className="callout-icon-gutter">{renderCalloutIcon(callout.kind)}</span>
              <div className="callout-body">{children}</div>
            </div>
          </blockquote>
        );
      },
      pre({ children }: { children?: ReactNode }) {
        const child = Array.isArray(children) ? children[0] : children;
        if (
          child &&
          typeof child === 'object' &&
          'props' in child &&
          child.props &&
          typeof child.props === 'object'
        ) {
          const props = child.props as { className?: string; children?: unknown };
          const className = props.className || '';
          const rawCode = String(props.children ?? '').replace(/\n$/, '');

          if (className.includes('language-mermaid')) {
            return (
              <div style={{ margin: '14px 0' }}>
                <DiagramCard
                  format="mermaid"
                  title="Architecture & Flow Diagram"
                  source={rawCode.trim()}
                  knownFiles={knownFiles}
                  knownModules={knownModules}
                  onOpenCodePeek={onOpenCodePeek}
                  onAskPrompt={onAskPrompt}
                />
              </div>
            );
          }
          if (className.includes('language-d2')) {
            return (
              <div style={{ margin: '14px 0' }}>
                <DiagramCard
                  format="d2"
                  title="Architecture Diagram"
                  source={rawCode.trim()}
                  knownFiles={knownFiles}
                  knownModules={knownModules}
                  onOpenCodePeek={onOpenCodePeek}
                  onAskPrompt={onAskPrompt}
                />
              </div>
            );
          }

          if (rawCode.length > 0) {
            const langMatch = className.match(/language-([A-Za-z0-9_-]+)/);
            return (
              <CodeBlockWithCopy
                language={langMatch?.[1] ?? 'text'}
                rawCode={rawCode}
                className={className}
              />
            );
          }
        }
        return (
          <InsidePreContext.Provider value={true}>
            <pre>{children}</pre>
          </InsidePreContext.Provider>
        );
      },
      code({ className, children }: { className?: string; children?: ReactNode }) {
        const insidePre = useContext(InsidePreContext);
        const rawText = String(children ?? '');
        const isBlock =
          insidePre ||
          Boolean(className && className.includes('language-')) ||
          rawText.includes('\n');

        if (!isBlock && onOpenCodePeek) {
          const target = parseCodeCitation(rawText, { knownFiles });
          if (target) {
            return (
              <button
                type="button"
                className="inline-citation-chip"
                onClick={() => onOpenCodePeek(target)}
                title="Click to peek in Read-Only Inspector"
              >
                {target.kind === 'git' ? (
                  <GitCommitHorizontal
                    size={12}
                    className="inline-citation-icon"
                    aria-hidden="true"
                  />
                ) : (
                  <FileCode
                    size={12}
                    className="inline-citation-icon"
                    aria-hidden="true"
                  />
                )}
                <span>{children}</span>
              </button>
            );
          }
        }

        return <code className={className}>{children}</code>;
      },
    }),
    [knownFiles, knownModules, onOpenCodePeek, onAskPrompt]
  );

  return (
    <div className={isStreaming ? 'prose is-streaming' : 'prose'}>
      {segments.map((seg, index) => {
        if (seg.type === 'visual') {
          const visual = visualsById?.get(seg.visualId);
          if (!visual) return null;
          return (
            <div key={`vis-${seg.visualId}-${index}`} className="inline-visual-slot">
              {visual.kind === 'mermaid' ? (
                <DiagramCard
                  format="mermaid"
                  title={visual.title}
                  caption={visual.caption}
                  source={visual.source}
                  knownFiles={knownFiles}
                  knownModules={knownModules}
                  onOpenCodePeek={onOpenCodePeek}
                  onAskPrompt={onAskPrompt}
                />
              ) : visual.kind === 'd2' ? (
                <DiagramCard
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
              ) : visual.kind === 'walkthrough' ? (
                <WalkthroughCard
                  visual={visual}
                  onOpenCodePeek={onOpenCodePeek}
                  onAskPrompt={onAskPrompt}
                />
              ) : (
                <ConceptVisualCard visual={visual} />
              )}
            </div>
          );
        }

        return (
          <ReactMarkdown
            key={`md-${index}`}
            remarkPlugins={remarkPlugins}
            components={markdownComponents}
          >
            {seg.content}
          </ReactMarkdown>
        );
      })}
    </div>
  );
}
