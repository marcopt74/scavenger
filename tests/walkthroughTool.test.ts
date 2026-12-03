import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WalkthroughCard } from '../src/client/components/WalkthroughCard.js';
import { GuardrailViolationError } from '../src/server/guardrails/pathGuard.js';
import { generateSessionHandbook } from '../src/server/session/handbookGenerator.js';
import { createSession } from '../src/server/session/sessionStore.js';
import { buildWalkthroughArtifact } from '../src/server/tools/agentTools.js';
import type { RootReconSummary } from '../src/shared/types.js';

describe('render_walkthrough tool, WalkthroughCard & handbook export', () => {
  let tempRepo: string;

  beforeEach(async () => {
    tempRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'scavenger-wt-'));
    await fs.mkdir(path.join(tempRepo, 'src'), { recursive: true });
    await fs.writeFile(
      path.join(tempRepo, 'src', 'entry.ts'),
      [
        'export function handleInput(raw: string): string {',
        '  const cleaned = raw.trim();',
        '  if (!cleaned) throw new Error("Empty");',
        '  return cleaned.toUpperCase();',
        '}',
      ].join('\n'),
      'utf8'
    );
  });

  afterEach(async () => {
    await fs.rm(tempRepo, { recursive: true, force: true });
  });

  function makeTestSession() {
    const recon: RootReconSummary = {
      repoName: 'wt-demo',
      repoPath: tempRepo,
      isGitRepo: false,
      topLevelTree: 'wt-demo/\n└── src/',
      topLevelEntries: [{ name: 'src', type: 'dir' }],
      manifests: [],
      recentMilestones: [],
      recentTags: [],
      topContributors: [],
      detectedStack: ['TypeScript'],
      inspectedAt: new Date().toISOString(),
    };
    return createSession(recon);
  }

  it('grounds walkthrough code snippets directly from disk and records observedFiles', async () => {
    const session = makeTestSession();
    const artifact = await buildWalkthroughArtifact(session, {
      title: 'Input Normalization Trace',
      scenario: 'User submits "  hello  " to handleInput.',
      steps: [
        {
          title: 'Trim and Validate',
          summary: 'Trims whitespace and rejects empty strings at the boundary.',
          filePath: 'src/entry.ts',
          startLine: 1,
          endLine: 4,
          stateBefore: '"  hello  "',
          stateAfter: '"HELLO"',
          whyItMatters: 'Prevents empty inputs from propagating deeper.',
        },
        {
          title: 'Return Normalized Value',
          summary: 'Hands uppercase string back to caller.',
          filePath: 'src/entry.ts',
          startLine: 4,
          endLine: 5,
        },
      ],
    });

    expect(artifact.kind).toBe('walkthrough');
    expect(artifact.steps).toHaveLength(2);
    expect(artifact.steps[0].codeSnippet).toContain('export function handleInput');
    expect(artifact.steps[0].codeSnippet).not.toMatch(/^\s*\d+\s\|/m);
    expect(artifact.steps[0].language).toBe('typescript');
    expect(session.observedFiles.has('src/entry.ts')).toBe(true);

    const ssrHtml = renderToStaticMarkup(
      createElement(WalkthroughCard, {
        visual: artifact,
        onOpenCodePeek: () => {},
        onAskPrompt: () => {},
      })
    );
    expect(ssrHtml).toContain('Input Normalization Trace');
    expect(ssrHtml).toContain('Trim and Validate');
    expect(ssrHtml).toContain('handleInput');
    expect(ssrHtml).toContain('Before');
    expect(ssrHtml).toContain('After');
  });

  it('blocks path traversal inside walkthrough file references', async () => {
    const session = makeTestSession();
    await expect(
      buildWalkthroughArtifact(session, {
        title: 'Traversal Attempt',
        scenario: 'Attempt to escape repo.',
        steps: [
          {
            title: 'Escape',
            summary: 'Should be rejected.',
            filePath: '../../etc/passwd',
          },
          {
            title: 'Follow-up',
            summary: 'Second step.',
          },
        ],
      })
    ).rejects.toThrow(GuardrailViolationError);
  });

  it('exports walkthroughs cleanly and expands/strips [[visual:id]] markers in MD & HTML handbooks', async () => {
    const session = makeTestSession();
    const artifact = await buildWalkthroughArtifact(session, {
      title: 'Execution Trace',
      scenario: 'Caller invokes handleInput.',
      steps: [
        {
          title: 'Normalize',
          summary: 'Trims and uppercases input.',
          filePath: 'src/entry.ts',
          startLine: 1,
          endLine: 4,
          stateBefore: '"abc"',
          stateAfter: '"ABC"',
        },
        {
          title: 'Complete',
          summary: 'Returns result.',
        },
      ],
    });

    session.messages.push({
      id: 'msg_test_wt',
      role: 'assistant',
      content: [
        '> **In one sentence:** `handleInput` normalizes raw strings.',
        '',
        `[[visual:${artifact.id}]]`,
        '',
        '[[visual:unknown_id]]',
      ].join('\n'),
      createdAt: new Date().toISOString(),
      stage: 3,
      topicTitle: 'Core Flows',
      visuals: [artifact],
    });

    const mdHandbook = await generateSessionHandbook(session, 'md');
    expect(mdHandbook.content).toContain('Interactive Walkthrough: Execution Trace');
    expect(mdHandbook.content).toContain('Step 1: Normalize');
    expect(mdHandbook.content).not.toContain('[[visual:');

    const htmlHandbook = await generateSessionHandbook(session, 'html');
    expect(htmlHandbook.content).toContain('visual-walkthrough');
    expect(htmlHandbook.content).toContain('callout-summary');
    expect(htmlHandbook.content).not.toContain('[[visual:');
  });
});
