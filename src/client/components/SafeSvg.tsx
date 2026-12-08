import { useMemo } from 'react';
import type { MouseEventHandler } from 'react';
import { sanitizeSvg } from '../../shared/svgSanitizer';

interface SafeSvgProps {
  markup: string;
  className?: string;
  onClick?: MouseEventHandler<HTMLDivElement>;
  /**
   * Only enable for Mermaid strict-mode SVGs that may contain read-only `<foreignObject>` labels.
   * Keep `false` (default) for LLM-authored SVGs and D2 output.
   */
  allowSafeHtmlLabels?: boolean;
}

/**
 * Single auditable mount point for inline SVG markup in the client.
 * Every SVG is passed through the canonical `sanitizeSvg` allowlist before mounting.
 */
export function SafeSvg({
  markup,
  className,
  onClick,
  allowSafeHtmlLabels = false,
}: SafeSvgProps) {
  const safeHtml = useMemo(
    () => sanitizeSvg(markup, { allowSafeHtmlLabels }) ?? '',
    [markup, allowSafeHtmlLabels]
  );

  if (!safeHtml) {
    return null;
  }

  return (
    <div
      className={className}
      onClick={onClick}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
