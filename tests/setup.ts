import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';

const workerTmpRoot = path.join(os.tmpdir(), `scavenger-vitest-${process.pid}`);
fs.mkdirSync(workerTmpRoot, { recursive: true, mode: 0o700 });

if (!process.env.SCAVENGER_CONFIG_PATH) {
  process.env.SCAVENGER_CONFIG_PATH = path.join(workerTmpRoot, 'config.json');
}
if (!process.env.SCAVENGER_KNOWLEDGE_DIR) {
  process.env.SCAVENGER_KNOWLEDGE_DIR = path.join(workerTmpRoot, 'knowledge');
}
if (!process.env.SCAVENGER_SESSIONS_DIR) {
  process.env.SCAVENGER_SESSIONS_DIR = path.join(workerTmpRoot, 'sessions');
}

afterAll(() => {
  try {
    fs.rmSync(workerTmpRoot, { recursive: true, force: true });
  } catch {
    // Best-effort tmp cleanup
  }
});
