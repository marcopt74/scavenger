#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? process.cwd());

const PROVIDER_TOKENS = [
  'agy',
  'copilot',
  'google',
  'openai',
  'anthropic',
  'openai-compatible',
  'demo',
];
const TONE_TOKENS = ['kid', 'newbie', 'expert'];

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

for (const file of walk(path.join(root, 'src'))) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');

  if (rel !== 'src/shared/types.ts') {
    const arrayRe = /\[([^\[\]]{10,300})\]/g;
    let m;
    while ((m = arrayRe.exec(text))) {
      const body = m[1];
      const matchedProviders = PROVIDER_TOKENS.filter((tok) =>
        new RegExp(`['"]${tok}['"]`).test(body)
      );
      if (matchedProviders.length >= 3) {
        const line = lineOf(text, m.index);
        errors.push(
          `${rel}:${line}: hardcoded provider list (${matchedProviders.join(', ')}). Import PROVIDER_IDS / REAL_PROVIDER_IDS from src/shared/types or providerIdSchema / providerSelectionSchema from src/server/routes/schemas instead.`
        );
      }
    }
  }

  if (rel !== 'src/shared/types.ts' && rel !== 'src/server/routes/schemas.ts') {
    const toneEnumRe = /z\.enum\(\s*\[([^\[\]]+)\]\s*\)/g;
    let m;
    while ((m = toneEnumRe.exec(text))) {
      const matchedTones = TONE_TOKENS.filter((tok) => new RegExp(`['"]${tok}['"]`).test(m[1]));
      if (matchedTones.length === TONE_TOKENS.length) {
        const line = lineOf(text, m.index);
        errors.push(
          `${rel}:${line}: inline tone z.enum([${matchedTones.join(', ')}]). Import toneSchema from src/server/routes/schemas or CONVERSATION_TONES from src/shared/types instead.`
        );
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`Single-source check failed (${errors.length} violation${errors.length === 1 ? '' : 's'}):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log('Single-source check passed.');
