import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Resolves a local Scavenger storage path (under `~/.scavenger/` by default),
 * with automatic isolation under `os.tmpdir()` during Vitest runs so tests
 * never pollute the user's home directory or read real credentials.
 */
export function resolveLocalStorePath(
  envVarName: string,
  defaultSubpath: string,
  vitestSubpath: string = defaultSubpath
): string {
  const custom = process.env[envVarName]?.trim();
  if (custom) {
    return path.resolve(custom);
  }
  if (process.env.VITEST) {
    return path.join(os.tmpdir(), `scavenger-vitest-${process.pid}`, vitestSubpath);
  }
  return path.join(os.homedir(), '.scavenger', defaultSubpath);
}

/**
 * Ensures a private local directory exists with `0700` permissions and, when
 * provided, writes a self-contained `.gitignore` (`*`) with `0600` permissions.
 */
export function ensurePrivateDirSync(dir: string, gitignoreContent?: string): string {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // Ignore on platforms without POSIX chmod
  }

  if (gitignoreContent) {
    const gitignorePath = path.join(dir, '.gitignore');
    try {
      if (!fs.existsSync(gitignorePath)) {
        fs.writeFileSync(gitignorePath, gitignoreContent, {
          encoding: 'utf8',
          mode: 0o600,
        });
      }
    } catch {
      // Best-effort safeguard
    }
  }

  return dir;
}

/**
 * Atomically writes JSON to disk with `0600` owner-only permissions using a
 * randomized temporary sibling file and `fs.renameSync`.
 */
export function writeJsonAtomicSync(
  filePath: string,
  data: unknown,
  options?: { tmpPrefix?: string; gitignoreContent?: string }
): string {
  const dir = ensurePrivateDirSync(path.dirname(filePath), options?.gitignoreContent);
  const prefix = options?.tmpPrefix ?? '.tmp';
  const tmpPath = path.join(dir, `${prefix}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  const serialized = `${JSON.stringify(data, null, 2)}\n`;

  fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });

  try {
    fs.chmodSync(tmpPath, 0o600);
  } catch {
    // Ignore on platforms without POSIX chmod
  }

  fs.renameSync(tmpPath, filePath);

  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore on platforms without POSIX chmod
  }

  return filePath;
}
