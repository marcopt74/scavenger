import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(REPO_ROOT, 'src');

function collectFiles(dir: string, exts: ReadonlySet<string>): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(abs, exts));
    } else if (exts.has(path.extname(entry.name))) {
      results.push(abs);
    }
  }
  return results.sort();
}

function toRel(absPath: string): string {
  return path.relative(REPO_ROOT, absPath).split(path.sep).join('/');
}

const TS_EXTS = new Set(['.ts', '.tsx']);
const ALL_SRC_FILES = collectFiles(SRC_DIR, TS_EXTS);
const SERVER_FILES = ALL_SRC_FILES.filter((f) => toRel(f).startsWith('src/server/'));
const SHARED_FILES = ALL_SRC_FILES.filter((f) => toRel(f).startsWith('src/shared/'));
const CLIENT_FILES = ALL_SRC_FILES.filter((f) => toRel(f).startsWith('src/client/'));

/**
 * Modules explicitly reviewed and permitted to import `node:fs` / `node:fs/promises`.
 * Adding a new module here requires reviewing Scavenger's read-only guarantee (CONTRIBUTING.md).
 */
const ALLOWED_FS_MODULES = new Set([
  'src/server/guardrails/pathGuard.ts',
  'src/server/tools/fsTools.ts',
  'src/server/tools/dirBrowser.ts',
  'src/server/tools/rootRecon.ts',
  'src/server/knowledge/staticIndexer.ts',
  'src/server/persistence/privateStore.ts',
  'src/server/settingsStore.ts',
  'src/server/knowledge/knowledgeStore.ts',
  'src/server/session/sessionStore.ts',
  'src/server/agyAuth.ts',
  'src/server/agyLanguageModel.ts',
  'src/server/copilotAuth.ts',
  'src/server/index.ts',
]);

/**
 * Modules explicitly reviewed and permitted to spawn child processes (always shell: false).
 */
const ALLOWED_CHILD_PROCESS_MODULES = new Set([
  'src/server/guardrails/gitGuard.ts',
  'src/server/tools/visualTools.ts',
  'src/server/agyAuth.ts',
  'src/server/agyLanguageModel.ts',
  'src/server/copilotAuth.ts',
]);

/**
 * Non-user-facing process.env references (OS/runtime globals, internal test overrides, legacy aliases).
 */
const EXEMPT_ENV_VARS = new Set([
  'HOME',
  'PATH',
  'VITEST',
  'XDG_CONFIG_HOME',
  'LOCALAPPDATA',
  // Legacy / secondary aliases documented inline
  'GEMINI_API_KEY',
  'COPILOT_GITHUB_TOKEN',
  'GH_COPILOT_TOKEN',
  'GITHUB_ENTERPRISE_URL',
  // Internal test-isolation & endpoint override hooks
  'GITHUB_COPILOT_DEVICE_CODE_URL',
  'GITHUB_COPILOT_DEVICE_TOKEN_URL',
  'GITHUB_COPILOT_TOKEN_URL',
  'SCAVENGER_AGY_ALLOW_CLI_CHECK',
  'SCAVENGER_COPILOT_ALLOW_GH_FALLBACK',
  'SCAVENGER_COPILOT_CONFIG_DIR',
]);

const STATIC_IMPORT_RE = /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;

function extractModuleSpecifiers(content: string): string[] {
  const specs: string[] = [];
  let match: RegExpExecArray | null = null;
  STATIC_IMPORT_RE.lastIndex = 0;
  while (true) {
    match = STATIC_IMPORT_RE.exec(content);
    if (!match) break;
    specs.push(match[1]);
  }
  const dynamicRe = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  while (true) {
    match = dynamicRe.exec(content);
    if (!match) break;
    specs.push(match[1]);
  }
  return specs;
}

describe('Architectural & Anti-Slop Guardrails (Layer 1 & Layer 2 Invariants)', () => {
  it('enforces strict allowlists on filesystem and child_process imports and forbids shell execution', () => {
    const unauthorizedFs: string[] = [];
    const unauthorizedChildProc: string[] = [];
    const unsafeShellCalls: string[] = [];

    for (const file of ALL_SRC_FILES) {
      const rel = toRel(file);
      const content = fs.readFileSync(file, 'utf8');
      const specs = extractModuleSpecifiers(content);

      for (const spec of specs) {
        if (spec === 'fs' || spec === 'node:fs' || spec === 'fs/promises' || spec === 'node:fs/promises') {
          if (!ALLOWED_FS_MODULES.has(rel)) {
            unauthorizedFs.push(`${rel} -> ${spec}`);
          }
        }
        if (spec === 'child_process' || spec === 'node:child_process') {
          if (!ALLOWED_CHILD_PROCESS_MODULES.has(rel)) {
            unauthorizedChildProc.push(`${rel} -> ${spec}`);
          }
        }
      }

      if (/\bexec(?:Sync)?\s*\(/.test(content) && !/\b(?:regex|re)\.exec\s*\(/i.test(content)) {
        // Check specifically for child_process exec/execSync imports
        if (/\bimport\s*\{[^}]*\bexec(?:Sync)?\b[^}]*\}\s*from\s*['"](?:node:)?child_process['"]/.test(content)) {
          unsafeShellCalls.push(`${rel}: imports shell-spawning exec/execSync`);
        }
      }
      if (/shell\s*:\s*true/.test(content)) {
        unsafeShellCalls.push(`${rel}: sets shell: true`);
      }
    }

    expect(unauthorizedFs).toEqual([]);
    expect(unauthorizedChildProc).toEqual([]);
    expect(unsafeShellCalls).toEqual([]);
  });

  it('enforces strict client/server/shared module boundaries', () => {
    const violations: string[] = [];

    for (const file of CLIENT_FILES) {
      const rel = toRel(file);
      const specs = extractModuleSpecifiers(fs.readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec.startsWith('node:') || spec.includes('/server/') || spec.endsWith('/server')) {
          violations.push(`${rel} -> ${spec}`);
        }
      }
    }

    for (const file of [...SERVER_FILES, ...SHARED_FILES]) {
      const rel = toRel(file);
      const specs = extractModuleSpecifiers(fs.readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec.includes('/client/') || spec.endsWith('/client')) {
          violations.push(`${rel} -> ${spec}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('enforces ESM .js extension conventions (required in server/shared, omitted in client)', () => {
    const violations: string[] = [];

    for (const file of [...SERVER_FILES, ...SHARED_FILES]) {
      const rel = toRel(file);
      const specs = extractModuleSpecifiers(fs.readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec.startsWith('.') && !spec.endsWith('.js') && !spec.endsWith('.json')) {
          violations.push(`${rel}: relative import "${spec}" must end with .js`);
        }
      }
    }

    for (const file of CLIENT_FILES) {
      const rel = toRel(file);
      const specs = extractModuleSpecifiers(fs.readFileSync(file, 'utf8'));
      for (const spec of specs) {
        if (spec.startsWith('.') && spec.endsWith('.js')) {
          violations.push(`${rel}: client relative import "${spec}" must omit .js suffix`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('confines dangerouslySetInnerHTML to SafeSvg.tsx and forbids innerHTML/outerHTML and phantom suppressions', () => {
    const violations: string[] = [];

    for (const file of ALL_SRC_FILES) {
      const rel = toRel(file);
      const content = fs.readFileSync(file, 'utf8');

      if (content.includes('dangerouslySetInnerHTML') && rel !== 'src/client/components/SafeSvg.tsx') {
        violations.push(`${rel}: dangerouslySetInnerHTML must only live in SafeSvg.tsx`);
      }
      if (/\.(?:innerHTML|outerHTML)\b/.test(content)) {
        violations.push(`${rel}: uses innerHTML/outerHTML instead of safe DOM/XML parsing`);
      }
      if (/eslint-disable|@ts-ignore|@ts-nocheck/.test(content)) {
        violations.push(`${rel}: contains forbidden/phantom linter or TS suppression comment`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('enforces single source of truth for provider lists and git subcommand allowlist in routes & tools', () => {
    const routeFiles = SERVER_FILES.filter((f) => toRel(f).startsWith('src/server/routes/'));
    const violations: string[] = [];

    for (const file of routeFiles) {
      const rel = toRel(file);
      const content = fs.readFileSync(file, 'utf8');
      if (/z\.enum\(\s*\[[^\]]*['"]openai-compatible['"]/.test(content)) {
        violations.push(`${rel}: hardcodes provider z.enum instead of reusing PROVIDER_IDS`);
      }
    }

    const agentToolsContent = fs.readFileSync(
      path.join(REPO_ROOT, 'src/server/tools/agentTools.ts'),
      'utf8'
    );
    if (/z\.enum\(\s*\[[^\]]*['"]ls-files['"]/.test(agentToolsContent)) {
      violations.push('src/server/tools/agentTools.ts: hardcodes git subcommands instead of reusing ALLOWED_GIT_SUBCOMMANDS');
    }

    expect(violations).toEqual([]);
  });

  it('keeps all user-facing server process.env variables documented in .env.example', () => {
    const envExample = fs.readFileSync(path.join(REPO_ROOT, '.env.example'), 'utf8');
    const documented = new Set<string>();
    for (const line of envExample.split(/\r?\n/)) {
      const match = line.match(/^\s*#?\s*([A-Z][A-Z0-9_]+)\s*=/);
      if (match) {
        documented.add(match[1]);
      }
    }

    const missing: string[] = [];
    const seen = new Set<string>();
    for (const file of SERVER_FILES) {
      const content = fs.readFileSync(file, 'utf8');
      const patterns = [
        /process\.env\.([A-Z][A-Z0-9_]+)/g,
        /resolvePrivateStorePath\(\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
      ];
      for (const re of patterns) {
        let match: RegExpExecArray | null = null;
        while (true) {
          match = re.exec(content);
          if (!match) break;
          const name = match[1];
          if (seen.has(name) || EXEMPT_ENV_VARS.has(name)) continue;
          seen.add(name);
          if (!documented.has(name)) {
            missing.push(`${name} (used in ${toRel(file)})`);
          }
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
