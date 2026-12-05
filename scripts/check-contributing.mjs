#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? process.cwd());

const CHILD_PROCESS_ALLOWLIST = new Set([
  'src/server/guardrails/gitGuard.ts',
  'src/server/tools/visualTools.ts',
  'src/server/copilotAuth.ts',
  'src/server/agyAuth.ts',
  'src/server/agyLanguageModel.ts',
]);

const SERVER_FS_ALLOWLIST = new Set([
  'src/server/guardrails/pathGuard.ts',
  'src/server/tools/fsTools.ts',
  'src/server/tools/rootRecon.ts',
  'src/server/tools/dirBrowser.ts',
  'src/server/knowledge/staticIndexer.ts',
  'src/server/knowledge/knowledgeStore.ts',
  'src/server/session/sessionStore.ts',
  'src/server/settingsStore.ts',
  'src/server/copilotAuth.ts',
  'src/server/agyAuth.ts',
  'src/server/agyLanguageModel.ts',
  'src/server/index.ts',
  'src/server/persistence/privateStore.ts',
]);

// OS, test-harness, and secondary alias env vars that do not belong in .env.example / README.
const INTERNAL_OR_ALIAS_ENV_VARS = new Set([
  'PATH',
  'HOME',
  'VITEST',
  'XDG_CONFIG_HOME',
  'LOCALAPPDATA',
  'COPILOT_GITHUB_TOKEN',
  'GH_COPILOT_TOKEN',
  'GITHUB_ENTERPRISE_URL',
  'GITHUB_COPILOT_TOKEN_URL',
  'GITHUB_COPILOT_DEVICE_CODE_URL',
  'GITHUB_COPILOT_DEVICE_TOKEN_URL',
  'SCAVENGER_AGY_ALLOW_CLI_CHECK',
  'SCAVENGER_COPILOT_ALLOW_GH_FALLBACK',
  'SCAVENGER_COPILOT_CONFIG_DIR',
]);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

const errors = [];
const srcFiles = walk(path.join(root, 'src'));
const testFiles = walk(path.join(root, 'tests'));

// 1. Import suffix convention: .js required in src/server, src/shared, tests; forbidden in src/client.
const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?[\s\S]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g;

for (const file of [...srcFiles, ...testFiles]) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');
  const isClient = rel.startsWith('src/client/');
  let m;
  while ((m = IMPORT_RE.exec(text))) {
    const spec = m[1] || m[2];
    if (/\.(css|svg|json|png|jpg|webp)$/.test(spec)) continue;
    const line = lineOf(text, m.index);
    if (isClient && spec.endsWith('.js')) {
      errors.push(
        `${rel}:${line}: client import "${spec}" must omit the .js suffix (Vite resolves TS paths).`
      );
    } else if (!isClient && !spec.endsWith('.js')) {
      errors.push(
        `${rel}:${line}: ESM server/shared/test import "${spec}" must include a .js suffix for NodeNext runtime.`
      );
    }
  }
}

// 2. Read-only guardrail boundaries for node:child_process and node:fs in src/server/.
const CP_IMPORT_RE = /from\s+['"](?:node:)?child_process['"]/;
const FS_IMPORT_RE = /from\s+['"](?:node:)?fs(?:\/promises)?['"]/;
const GIT_SPAWN_RE = /\b(?:execFile|execFileSync|spawn|spawnSync|exec|execSync)\s*\(\s*['"]git['"]/;

for (const file of srcFiles) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  if (!rel.startsWith('src/server/')) continue;
  const text = fs.readFileSync(file, 'utf8');

  const cpMatch = CP_IMPORT_RE.exec(text);
  if (cpMatch && !CHILD_PROCESS_ALLOWLIST.has(rel)) {
    errors.push(
      `${rel}:${lineOf(text, cpMatch.index)}: direct child_process import outside allowlist. Use runReadOnlyGit() from src/server/guardrails/gitGuard.ts for git access.`
    );
  }

  const gitMatch = GIT_SPAWN_RE.exec(text);
  if (gitMatch && rel !== 'src/server/guardrails/gitGuard.ts') {
    errors.push(
      `${rel}:${lineOf(text, gitMatch.index)}: direct git subprocess call. Route all git execution through runReadOnlyGit() in src/server/guardrails/gitGuard.ts.`
    );
  }

  const fsMatch = FS_IMPORT_RE.exec(text);
  if (fsMatch && !SERVER_FS_ALLOWLIST.has(rel)) {
    errors.push(
      `${rel}:${lineOf(text, fsMatch.index)}: direct fs import outside allowlist. Route inspected-repo access through src/server/guardrails/pathGuard.ts and src/server/tools/fsTools.ts.`
    );
  }
}

// 3. Environment variable documentation sync (.env.example + README.md).
const envExamplePath = path.join(root, '.env.example');
const readmePath = path.join(root, 'README.md');
const envExample = fs.existsSync(envExamplePath) ? fs.readFileSync(envExamplePath, 'utf8') : '';
const readme = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, 'utf8') : '';

const envRefs = new Map();
for (const file of srcFiles) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) {
    const name = m[1];
    if (INTERNAL_OR_ALIAS_ENV_VARS.has(name)) continue;
    if (!envRefs.has(name)) envRefs.set(name, `${rel}:${lineOf(text, m.index)}`);
  }
}

for (const [name, loc] of [...envRefs.entries()].sort()) {
  if (!envExample.includes(name)) {
    errors.push(
      `${loc}: env var ${name} is missing from .env.example. Add a safe placeholder in .env.example or classify it in scripts/check-contributing.mjs.`
    );
  }
  if (!readme.includes(name)) {
    errors.push(
      `${loc}: env var ${name} is missing from README.md. Document it in the README configuration table or classify it in scripts/check-contributing.mjs.`
    );
  }
}

if (errors.length > 0) {
  console.error(
    `CONTRIBUTING convention check failed (${errors.length} violation${errors.length === 1 ? '' : 's'}):`
  );
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log('CONTRIBUTING convention check passed.');
