#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? process.cwd());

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

for (const file of walk(path.join(root, 'src'))) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const lines = fs.readFileSync(file, 'utf8').split('\n');

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;

    if (rel.startsWith('src/server/') && rel !== 'src/server/routes/sse.ts') {
      if (/\bwriteSSE\s*\(/.test(line)) {
        errors.push(
          `${rel}:${lineNo}: direct stream.writeSSE() bypasses serialized flushing. Use streamSerializedSSE() from src/server/routes/sse.ts instead.`
        );
      }
      if (/\.textStream\b/.test(line)) {
        errors.push(
          `${rel}:${lineNo}: iterating .textStream silently swallows AI SDK stream errors. Iterate result.fullStream with onError via consumeStreamText in src/server/agent/orchestrator.ts instead.`
        );
      }
    }

    if (rel.startsWith('src/client/') && rel !== 'src/client/api/sse.ts') {
      if (/\.split\(['"]\\n\\n['"]\)/.test(line)) {
        errors.push(
          `${rel}:${lineNo}: manual SSE frame splitting duplicates parser logic. Use consumeSSEStream() from src/client/api/sse.ts instead.`
        );
      }
    }
  });
}

if (errors.length > 0) {
  console.error(`Streaming invariant check failed (${errors.length} violation${errors.length === 1 ? '' : 's'}):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log('Streaming invariant check passed.');
