import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  MarkdownRenderer,
  markHighlightSettled,
  resetSettledHighlights,
} from '../src/client/components/MarkdownRenderer.js';
import { tokenizeCodeLine } from '../src/client/utils/codeSyntaxHighlight.js';
import {
  classifyCalloutLabel,
  extractInlineVisualIds,
  splitMarkdownByVisualAnchors,
} from '../src/client/utils/highlightMarkdown.js';
import type { VisualArtifact } from '../src/shared/types.js';

describe('MarkdownRenderer yellow highlighter effect (remarkHighlighter)', () => {
  it('renders ==important idea== markers as <mark class="highlighter-mark"> with stroke variants', () => {
    const markdown = [
      'When onboarding onto a codebase, ==validate inputs at the outermost boundary== so downstream modules stay simple.',
      '',
      'Second paragraph with ==another core architectural invariant==.',
    ].join('\n');

    const html = renderToStaticMarkup(createElement(MarkdownRenderer, { content: markdown }));

    expect(html).toContain('<mark class="highlighter-mark highlighter-variant-1">validate inputs at the outermost boundary</mark>');
    expect(html).toContain('<mark class="highlighter-mark highlighter-variant-2">another core architectural invariant</mark>');
    expect(html).not.toContain('==');
  });

  it('supports nested inline code and bold inside ==...== highlights across sibling nodes', () => {
    const markdown =
      'Always ==treat `pathGuard.ts` as a **contract boundary**== before touching deeper files.';

    const html = renderToStaticMarkup(createElement(MarkdownRenderer, { content: markdown }));

    expect(html).toContain('<mark class="highlighter-mark highlighter-variant-1">');
    expect(html).toContain('treat <code>pathGuard.ts</code> as a <strong>contract boundary</strong>');
    expect(html).not.toContain('==');
  });

  it('does not corrupt == or === inside fenced code blocks, inline code, or equality expressions', () => {
    const markdown = [
      'In JavaScript, `a == b` and `a === b` compare values, while a == b in plain text with spaces is not a highlight.',
      '',
      '```ts',
      'const isMatch = left == right || left === "==not-a-highlight==";',
      '```',
    ].join('\n');

    const html = renderToStaticMarkup(createElement(MarkdownRenderer, { content: markdown }));

    expect(html).not.toContain('<mark');
    expect(html).toContain('<code>a == b</code>');
    expect(html).toContain('==not-a-highlight==');
  });

  it('renders a trailing unclosed ==phrase cleanly during live SSE streaming', () => {
    const streamingPartial =
      'Notice how root configuration ==actively defines the rules under which downstream modules';

    const html = renderToStaticMarkup(
      createElement(MarkdownRenderer, { content: streamingPartial })
    );

    expect(html).toContain(
      '<mark class="highlighter-mark highlighter-variant-1">actively defines the rules under which downstream modules</mark>'
    );
    expect(html).not.toContain('==');
  });

  it('applies smart fallback highlights to takeaway blockquotes and key conceptual bold phrases when no explicit ==...== exists', () => {
    const unmarkedLesson = [
      '### Understanding System Boundaries',
      '',
      'When exploring a large service, **dependency direction across module boundaries** determines how safely you can refactor internal helpers without breaking callers.',
      '',
      '> **Mental model to keep:** Outer modules handle changing inputs and presentation, while inner modules guard core invariants. Keep that separation clean.',
    ].join('\n');

    const html = renderToStaticMarkup(
      createElement(MarkdownRenderer, { content: unmarkedLesson })
    );

    expect(html).toContain('<mark class="highlighter-mark');
    expect(html).toContain('Outer modules handle changing inputs and presentation, while inner modules guard core invariants.');
    expect(html).toContain('<strong>dependency direction across module boundaries</strong>');
  });

  it('applies single-layer .prose.is-streaming class when streaming without duplicate nested .prose wrappers', () => {
    const html = renderToStaticMarkup(
      createElement(MarkdownRenderer, {
        content: 'Streaming live explanation with `inlineCode` and *italic* emphasis',
        isStreaming: true,
      })
    );

    expect(html.startsWith('<div class="prose is-streaming">')).toBe(true);
    expect(html).toContain('<code>inlineCode</code>');
    expect(html).toContain('<em>italic</em>');
  });

  it('classifies and renders semantic callout cards and collapsible Under the hood details', () => {
    expect(classifyCalloutLabel('In one sentence:')).toBe('summary');
    expect(classifyCalloutLabel('Analogy:')).toBe('analogy');
    expect(classifyCalloutLabel('Concrete example:')).toBe('example');
    expect(classifyCalloutLabel('Subtle behavior to notice:')).toBe('warning');
    expect(classifyCalloutLabel('Mental model to keep:')).toBe('takeaway');
    expect(classifyCalloutLabel('Under the hood:')).toBe('details');

    const markdown = [
      '> **In one sentence:** Validates incoming paths before touching disk.',
      '',
      '> **Analogy:** Like airport security checking tickets before boarding.',
      '',
      '> **Concrete example:** `../secret` throws immediately while `src/index.ts` resolves.',
      '',
      '> **Subtle behavior to notice:** Symlinks are resolved with `realpath` first.',
      '',
      '> **Under the hood:** Uses `fs.realpath` to normalize canonical paths.',
    ].join('\n');

    const html = renderToStaticMarkup(createElement(MarkdownRenderer, { content: markdown }));
    expect(html).toContain('callout-summary');
    expect(html).toContain('callout-analogy');
    expect(html).toContain('callout-example');
    expect(html).toContain('callout-warning');
    expect(html).toContain('<details class="callout-card callout-details">');
  });

  it('splits and renders inline [[visual:id]] anchors cleanly and annotates first glossary occurrence only', () => {
    const walkthrough: VisualArtifact = {
      id: 'vis_demo123',
      kind: 'walkthrough',
      title: 'Guardrail Check Trace',
      scenario: 'User asks to read a file.',
      steps: [
        { stepNumber: 1, title: 'Validate path', summary: 'Checks path boundaries.' },
        { stepNumber: 2, title: 'Read slice', summary: 'Returns bounded lines.' },
      ],
    };

    const md = [
      'Here is how **PathGuard** protects the repo.',
      '',
      '[[visual:vis_demo123]]',
      '',
      'Even if PathGuard runs twice, `PathGuard` inside code stays untouched and [[visual:missing_99]] is stripped.',
    ].join('\n');

    expect(extractInlineVisualIds(md)).toEqual(['vis_demo123']);
    const segments = splitMarkdownByVisualAnchors(md, new Set(['vis_demo123']));
    expect(segments.some((s) => s.type === 'visual' && s.visualId === 'vis_demo123')).toBe(true);

    const html = renderToStaticMarkup(
      createElement(MarkdownRenderer, {
        content: md,
        visualsById: new Map([['vis_demo123', walkthrough]]),
        glossary: [{ term: 'PathGuard', plainDefinition: 'Enforces read-only repo boundaries.' }],
      })
    );

    expect(html).toContain('inline-visual-slot');
    expect(html).toContain('Guardrail Check Trace');
    expect(html).not.toContain('[[visual:');
    const glossaryHits = html.match(/class="glossary-term"/g) ?? [];
    expect(glossaryHits.length).toBe(1);
    expect(html).toContain('data-definition="Enforces read-only repo boundaries."');
  });

  it('tokenizes code lines losslessly with zero-dependency syntax highlighting', () => {
    const sample = 'export async function check(x = 42): Promise<boolean> { return x === "==not-a-highlight=="; } // ok';
    const tokens = tokenizeCodeLine(sample, 'typescript');
    expect(tokens.map((t) => t.value).join('')).toBe(sample);
    expect(tokens.some((t) => t.type === 'keyword' && t.value === 'export')).toBe(true);
    expect(tokens.some((t) => t.type === 'string' && t.value === '"==not-a-highlight=="')).toBe(true);
    expect(tokens.some((t) => t.type === 'comment' && t.value === '// ok')).toBe(true);
  });

  it('suppresses smart fallback highlights while streaming so bold phrases do not flicker before explicit markers arrive', () => {
    const unmarkedWhileStreaming = [
      'When exploring a large service, **dependency direction across module boundaries** determines how safely you can refactor internal helpers without breaking callers.',
      '',
      '> **Mental model to keep:** Outer modules handle changing inputs and presentation, while inner modules guard core invariants.',
    ].join('\n');

    const streamingHtml = renderToStaticMarkup(
      createElement(MarkdownRenderer, { content: unmarkedWhileStreaming, isStreaming: true })
    );
    expect(streamingHtml).not.toContain('<mark');

    const finalizedHtml = renderToStaticMarkup(
      createElement(MarkdownRenderer, { content: unmarkedWhileStreaming, isStreaming: false })
    );
    expect(finalizedHtml).toContain('<mark class="highlighter-mark');
  });

  it('marks settled highlights with is-settled across streaming-to-finalized turn handoff without replaying sweep animation', () => {
    resetSettledHighlights();
    const turnKey = 'sess_demo:turn-2';
    const initialTail = 'Validate inputs at the outer boundary';
    const finalizedFull = 'Validate inputs at the outer boundary before any downstream work runs';

    const firstRender = renderToStaticMarkup(
      createElement(MarkdownRenderer, {
        content: `Rule: ==${initialTail}==`,
        turnKey,
        isStreaming: true,
      })
    );
    expect(firstRender).toContain('class="highlighter-mark highlighter-variant-1"');
    expect(firstRender).not.toContain('is-settled');

    markHighlightSettled(turnKey, initialTail);

    const finalizedSameTurn = renderToStaticMarkup(
      createElement(MarkdownRenderer, {
        content: `Rule: ==${finalizedFull}==`,
        turnKey,
        isStreaming: false,
      })
    );
    expect(finalizedSameTurn).toContain('class="highlighter-mark highlighter-variant-1 is-settled"');

    const freshTurn = renderToStaticMarkup(
      createElement(MarkdownRenderer, {
        content: `Rule: ==${finalizedFull}==`,
        turnKey: 'sess_demo:turn-3',
        isStreaming: false,
      })
    );
    expect(freshTurn).toContain('class="highlighter-mark highlighter-variant-1"');
    expect(freshTurn).not.toContain('is-settled');

    resetSettledHighlights();
  });
});
