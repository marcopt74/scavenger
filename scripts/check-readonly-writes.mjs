#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? process.cwd());

const WRITE_ALLOWLIST = new Set([
  'src/server/persistence/privateStore.ts',
  'src/server/agyLanguageModel.ts',
]);

const MUTATING_FS_RE =
  /\bfs\.(writeFile|writeFileSync|appendFile|appendFileSync|mkdir|mkdirSync|mkdtemp|mkdtempSync|rename|renameSync|rm|rmSync|unlink|unlinkSync|chmod|chmodSync|copyFile|copyFileSync|truncate|truncateSync)\s*\(/;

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

const errors = [];

for (const file of walk(path.join(root, 'src/server'))) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const lines = fs.readFileSync(file, 'utf8').split('\n');

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (!WRITE_ALLOWLIST.has(rel)) {
      const m = line.match(MUTATING_FS_RE);
      if (m) {
        errors.push(
          `${rel}:${lineNo}: direct mutating fs.${m[1]}() outside audited write boundary. Use src/server/persistence/privateStore.ts for ~/.scavenger stores, and never write to inspected repositories.`
        );
      }
    }

    if (rel !== 'src/server/health.ts' && /suggestedRepoPath\s*:\s*process\.cwd\(\)/.test(line)) {
      errors.push(
        `${rel}:${lineNo}: duplicated HealthInfo assembly. Call buildHealthSnapshot() from src/server/health.ts instead.`
      );
    }
  });
}

if (errors.length > 0) {
  console.error(
    `Read-only write boundary check failed (${errors.length} violation${errors.length === 1 ? '' : 's'}):`
  );
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log('Read-only write boundary check passed.');
