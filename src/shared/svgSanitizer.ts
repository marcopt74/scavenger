/**
 * Canonical, environment-agnostic SVG sanitizer shared by server (LLM Tier 2 SVGs,
 * D2 CLI output, HTML Handbook export) and client (`SafeSvg` and lightbox prep).
 *
 * Uses strict element allowlisting, proper tag/attribute tokenization (handling
 * slash-delimited attributes like `<svg/onload=...>`), entity-decoded URI checks,
 * and CSS sanitization rather than fragile regex denylists.
 */

export interface SanitizeSvgOptions {
  /** Ensures a default viewBox if the root `<svg>` lacks one. */
  defaultViewBox?: string;
  /**
   * Permits `<foreignObject>` with safe read-only text formatting elements
   * (`div`, `span`, `p`, `br`) for strict-mode Mermaid diagrams.
   * Always `false` for LLM-authored SVGs, D2 output, and exported handbooks.
   */
  allowSafeHtmlLabels?: boolean;
}

const STRIP_SUBTREE_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'audio',
  'video',
  'link',
  'meta',
  'base',
  'form',
  'input',
  'textarea',
  'button',
  'select',
  'option',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
  'handler',
  'listener',
  'mpath',
  'discard',
]);

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'defs',
  'symbol',
  'use',
  'title',
  'desc',
  'metadata',
  'style',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'textpath',
  'marker',
  'pattern',
  'clippath',
  'mask',
  'lineargradient',
  'radialgradient',
  'stop',
  'filter',
  'feblend',
  'fecolormatrix',
  'fecomponenttransfer',
  'fecomposite',
  'feconvolvematrix',
  'fediffuselighting',
  'fedisplacementmap',
  'fedropshadow',
  'feflood',
  'fefuncr',
  'fefuncg',
  'fefuncb',
  'fefunca',
  'fegaussianblur',
  'femerge',
  'femergenode',
  'femorphology',
  'feoffset',
  'fepointlight',
  'fespecularlighting',
  'fespotlight',
  'fetile',
  'feturbulence',
  'switch',
]);

const ALLOWED_HTML_LABEL_TAGS = new Set([
  'foreignobject',
  'div',
  'span',
  'p',
  'br',
  'b',
  'i',
  'strong',
  'em',
  'code',
]);

const ALLOWED_XMLNS_VALUES = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/1999/xhtml',
]);

const URI_ATTRIBUTES = new Set([
  'href',
  'xlink:href',
  'src',
  'action',
  'formaction',
  'poster',
  'data',
  'from',
  'to',
  'values',
]);

const BLOCKED_ATTRIBUTES = new Set([
  'srcdoc',
  'xlink:actuate',
  'xlink:show',
  'xlink:role',
  'xlink:arcrole',
  'autofocus',
]);

const INTERNAL_FRAGMENT_RE = /^#[a-zA-Z0-9_.:-]+$/;

function decodeEntitiesForInspection(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);?/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'");
}

function escapeAttrValue(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeCssText(css: string): string {
  // Neutralize CSS comments that could obfuscate keywords (e.g. ex/**/pression)
  let cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // Prevent breaking out of <style>
  cleaned = cleaned.replace(/[<>]/g, '');
  // Strip @import, @charset, expression(), -moz-binding, behavior:
  cleaned = cleaned
    .replace(/@import\b[^;}\n]*[;]?/gi, '')
    .replace(/@charset\b[^;}\n]*[;]?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/-moz-binding\s*:[^;}\n]*/gi, '')
    .replace(/behavior\s*:[^;}\n]*/gi, '');
  // Allow only internal fragment url(#id) references inside CSS
  cleaned = cleaned.replace(/url\s*\(([^)]*)\)/gi, (full, rawTarget: string) => {
    const decoded = decodeEntitiesForInspection(rawTarget)
      .trim()
      .replace(/^['"]|['"]$/g, '')
      .trim();
    return INTERNAL_FRAGMENT_RE.test(decoded) ? full : 'none';
  });
  return cleaned;
}

function stripDangerousSubtrees(markup: string, allowSafeHtmlLabels: boolean): string {
  const tagsToStrip = allowSafeHtmlLabels
    ? [...STRIP_SUBTREE_TAGS]
    : [...STRIP_SUBTREE_TAGS, 'foreignobject'];
  const alternation = tagsToStrip.join('|');
  const pairedRe = new RegExp(
    `<(${alternation})(?:[\\s/][^>]*)?>[\\s\\S]*?<\\/\\1\\s*>`,
    'gi'
  );
  const selfClosingOrOpenRe = new RegExp(`<\\/?(${alternation})(?:[\\s/][^>]*)?\\/?>`, 'gi');

  let prev = '';
  let current = markup;
  // Iterate to fixed point so nested reconstructions like `<scr<script>ipt>` cannot survive
  for (let pass = 0; pass < 6 && current !== prev; pass++) {
    prev = current;
    current = current.replace(pairedRe, '').replace(selfClosingOrOpenRe, '');
  }
  return current;
}

interface ParsedAttribute {
  name: string;
  value: string;
}

/**
 * Tokenizes attributes inside an SVG/HTML tag body, treating both whitespace and `/`
 * as attribute delimiters so payloads like `<svg/onload=alert(1)>` are reliably parsed.
 */
function parseTagAttributes(attrSlice: string): ParsedAttribute[] {
  const attrs: ParsedAttribute[] = [];
  const len = attrSlice.length;
  let i = 0;

  while (i < len) {
    // Skip whitespace and stray slashes between attributes
    while (i < len && (/\s/.test(attrSlice[i]) || attrSlice[i] === '/')) {
      i++;
    }
    if (i >= len) break;

    const nameStart = i;
    while (
      i < len &&
      !/\s/.test(attrSlice[i]) &&
      attrSlice[i] !== '=' &&
      attrSlice[i] !== '/' &&
      attrSlice[i] !== '>'
    ) {
      i++;
    }
    const rawName = attrSlice.slice(nameStart, i);
    if (!rawName) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(attrSlice[i])) {
      i++;
    }

    let value = '';
    if (i < len && attrSlice[i] === '=') {
      i++;
      while (i < len && /\s/.test(attrSlice[i])) {
        i++;
      }
      if (i < len && (attrSlice[i] === '"' || attrSlice[i] === "'")) {
        const quote = attrSlice[i++];
        const valStart = i;
        while (i < len && attrSlice[i] !== quote) {
          i++;
        }
        value = attrSlice.slice(valStart, i);
        if (i < len && attrSlice[i] === quote) {
          i++;
        }
      } else {
        const valStart = i;
        while (i < len && !/\s/.test(attrSlice[i]) && attrSlice[i] !== '>' && attrSlice[i] !== '/') {
          i++;
        }
        value = attrSlice.slice(valStart, i);
      }
    }

    attrs.push({ name: rawName, value });
  }

  return attrs;
}

function stripAsciiControlAndSpace(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) > 0x20) {
      out += value[i];
    }
  }
  return out;
}

function isSafeAttribute(attr: ParsedAttribute): { safe: boolean; value: string } {
  const lowerName = attr.name.toLowerCase();

  // Only allow valid XML/SVG attribute names
  if (!/^[a-z][a-z0-9_:-]*$/.test(lowerName)) {
    return { safe: false, value: '' };
  }

  // Block all event handlers (onload, onclick, onbegin, onerror, etc.)
  if (lowerName.startsWith('on')) {
    return { safe: false, value: '' };
  }

  if (BLOCKED_ATTRIBUTES.has(lowerName)) {
    return { safe: false, value: '' };
  }

  const decoded = decodeEntitiesForInspection(attr.value);

  // Validate XML namespaces
  if (lowerName === 'xmlns' || lowerName.startsWith('xmlns:')) {
    const trimmed = decoded.trim();
    if (!ALLOWED_XMLNS_VALUES.has(trimmed)) {
      return { safe: false, value: '' };
    }
    return { safe: true, value: trimmed };
  }

  // Validate URI-bearing attributes strictly to internal `#id` fragments
  if (URI_ATTRIBUTES.has(lowerName)) {
    const normalized = stripAsciiControlAndSpace(decoded);
    if (!INTERNAL_FRAGMENT_RE.test(normalized)) {
      return { safe: false, value: '' };
    }
    return { safe: true, value: normalized };
  }

  // Sanitize inline style values
  if (lowerName === 'style') {
    const safeCss = sanitizeCssText(decoded).trim();
    if (!safeCss) {
      return { safe: false, value: '' };
    }
    return { safe: true, value: safeCss };
  }

  // Block dangerous URI schemes or external url(...) inside presentation attributes (fill, filter, clip-path, marker-end, etc.)
  const strippedControl = stripAsciiControlAndSpace(decoded).toLowerCase();
  if (
    strippedControl.includes('javascript:') ||
    strippedControl.includes('vbscript:') ||
    strippedControl.includes('data:text/html') ||
    strippedControl.includes('data:image/svg')
  ) {
    return { safe: false, value: '' };
  }

  if (/url\s*\(/i.test(decoded)) {
    const sanitizedVal = decoded.replace(/url\s*\(([^)]*)\)/gi, (full, rawTarget: string) => {
      const target = rawTarget.trim().replace(/^['"]|['"]$/g, '').trim();
      return INTERNAL_FRAGMENT_RE.test(target) ? full : 'none';
    });
    return { safe: true, value: sanitizedVal };
  }

  return { safe: true, value: attr.value };
}

/**
 * Extracts and strictly sanitizes an inline `<svg>` document.
 * Returns `null` if no valid `<svg>...</svg>` root exists.
 */
export function sanitizeSvg(raw: string, options?: SanitizeSvgOptions): string | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }

  const startIdx = raw.search(/<svg(?:[\s/>])/i);
  if (startIdx < 0) {
    return null;
  }
  const endMatch = raw.match(/<\/svg\s*>/gi);
  if (!endMatch) {
    return null;
  }
  const lastCloseIdx = raw.toLowerCase().lastIndexOf('</svg');
  const closeEndIdx = raw.indexOf('>', lastCloseIdx);
  if (lastCloseIdx < startIdx || closeEndIdx < 0) {
    return null;
  }

  let svg = raw.slice(startIdx, closeEndIdx + 1).trim();

  // Strip comments, XML declarations/PIs, DOCTYPE/ENTITY declarations, and CDATA wrappers
  svg = svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!ENTITY[\s\S]*?>/gi, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

  const allowSafeHtmlLabels = options?.allowSafeHtmlLabels === true;
  svg = stripDangerousSubtrees(svg, allowSafeHtmlLabels);

  // Sanitize contents of <style> blocks
  svg = svg.replace(
    /(<style(?:\s[^>]*)?>)([\s\S]*?)(<\/style\s*>)/gi,
    (_full, openTag: string, cssBody: string, closeTag: string) =>
      `${openTag}${sanitizeCssText(cssBody)}${closeTag}`
  );

  // Walk every tag with quote-aware scanning and rebuild using strict allowlists
  const out: string[] = [];
  let cursor = 0;
  let sawRootSvg = false;

  while (cursor < svg.length) {
    const lt = svg.indexOf('<', cursor);
    if (lt < 0) {
      out.push(svg.slice(cursor));
      break;
    }

    if (lt > cursor) {
      out.push(svg.slice(cursor, lt));
    }

    // Find tag end `>` respecting quoted attribute values
    let pos = lt + 1;
    let inQuote: '"' | "'" | null = null;
    while (pos < svg.length) {
      const ch = svg[pos];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
      } else if (ch === '>') {
        break;
      }
      pos++;
    }

    if (pos >= svg.length) {
      // Unterminated tag: drop safely
      break;
    }

    const inner = svg.slice(lt + 1, pos).trim();
    cursor = pos + 1;

    if (!inner || inner.startsWith('!') || inner.startsWith('?')) {
      continue;
    }

    const isClosing = inner.startsWith('/');
    if (isClosing) {
      const closeName = inner.slice(1).trim().split(/[\s/]/)[0]?.toLowerCase() ?? '';
      const isAllowed =
        ALLOWED_SVG_TAGS.has(closeName) ||
        (allowSafeHtmlLabels && ALLOWED_HTML_LABEL_TAGS.has(closeName));
      if (isAllowed) {
        const canonicalClose = CANONICAL_SVG_TAG_CASE[closeName] ?? closeName;
        out.push(`</${canonicalClose}>`);
      }
      continue;
    }

    const isSelfClosing = inner.endsWith('/');
    const bodyWithoutTrail = isSelfClosing ? inner.slice(0, -1) : inner;

    // Extract tag name up to first whitespace or `/`
    let nameEnd = 0;
    while (
      nameEnd < bodyWithoutTrail.length &&
      !/\s/.test(bodyWithoutTrail[nameEnd]) &&
      bodyWithoutTrail[nameEnd] !== '/'
    ) {
      nameEnd++;
    }
    const rawTagName = bodyWithoutTrail.slice(0, nameEnd);
    const lowerTagName = rawTagName.toLowerCase();
    const isAllowed =
      ALLOWED_SVG_TAGS.has(lowerTagName) ||
      (allowSafeHtmlLabels && ALLOWED_HTML_LABEL_TAGS.has(lowerTagName));

    if (!isAllowed) {
      continue;
    }

    const attrSlice = bodyWithoutTrail.slice(nameEnd);
    const parsedAttrs = parseTagAttributes(attrSlice);
    const safeAttrs: string[] = [];
    let hasXmlns = false;
    let hasViewBox = false;

    for (const attr of parsedAttrs) {
      const check = isSafeAttribute(attr);
      if (!check.safe) continue;
      const lowerAttr = attr.name.toLowerCase();
      if (lowerAttr === 'xmlns') hasXmlns = true;
      if (lowerAttr === 'viewbox') hasViewBox = true;
      // Preserve canonical camelCase for SVG viewBox/preserveAspectRatio/etc.
      safeAttrs.push(`${attr.name}="${escapeAttrValue(check.value)}"`);
    }

    if (lowerTagName === 'svg' && !sawRootSvg) {
      sawRootSvg = true;
      if (!hasXmlns) {
        safeAttrs.unshift('xmlns="http://www.w3.org/2000/svg"');
      }
      if (!hasViewBox && options?.defaultViewBox) {
        safeAttrs.push(`viewBox="${escapeAttrValue(options.defaultViewBox)}"`);
      }
    }

    const attrText = safeAttrs.length > 0 ? ` ${safeAttrs.join(' ')}` : '';
    // Preserve camelCase SVG element names that XML/SVG expects (e.g. linearGradient, clipPath, foreignObject)
    const canonicalTag = CANONICAL_SVG_TAG_CASE[lowerTagName] ?? lowerTagName;
    out.push(`<${canonicalTag}${attrText}${isSelfClosing ? ' />' : '>'}`);
  }

  const result = out.join('').trim();
  if (!/^<svg\b/i.test(result) || !/<\/svg>$/i.test(result)) {
    return null;
  }
  return result;
}

const CANONICAL_SVG_TAG_CASE: Record<string, string> = {
  clippath: 'clipPath',
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  textpath: 'textPath',
  foreignobject: 'foreignObject',
  feblend: 'feBlend',
  fecolormatrix: 'feColorMatrix',
  fecomponenttransfer: 'feComponentTransfer',
  fecomposite: 'feComposite',
  feconvolvematrix: 'feConvolveMatrix',
  fediffuselighting: 'feDiffuseLighting',
  fedisplacementmap: 'feDisplacementMap',
  fedropshadow: 'feDropShadow',
  feflood: 'feFlood',
  fefuncr: 'feFuncR',
  fefuncg: 'feFuncG',
  fefuncb: 'feFuncB',
  fefunca: 'feFuncA',
  fegaussianblur: 'feGaussianBlur',
  femerge: 'feMerge',
  femergenode: 'feMergeNode',
  femorphology: 'feMorphology',
  feoffset: 'feOffset',
  fepointlight: 'fePointLight',
  fespecularlighting: 'feSpecularLighting',
  fespotlight: 'feSpotLight',
  fetile: 'feTile',
  feturbulence: 'feTurbulence',
};
