import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function bestEffortChmod(targetPath: string, mode: number): void {
  try {
    fs.chmodSync(targetPath, mode);
  } catch {
    // Platforms without POSIX chmod (e.g. Windows)
  }
}

export function ensurePrivateDirSync(dir: string, gitignoreHeader?: string): string {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  bestEffortChmod(dir, 0o700);

  if (gitignoreHeader) {
    const gitignorePath = path.join(dir, '.gitignore');
    try {
      if (!fs.existsSync(gitignorePath)) {
        const content = [gitignoreHeader, '*', '!.gitignore', ''].join('\n');
        fs.writeFileSync(gitignorePath, content, { encoding: 'utf8', mode: 0o600 });
      }
    } catch {
      // Best-effort safeguard
    }
  }

  return dir;
}

export function writePrivateJsonAtomicSync(
  filePath: string,
  data: unknown,
  options: { tmpPrefix: string; gitignoreHeader?: string }
): void {
  const dir = ensurePrivateDirSync(path.dirname(filePath), options.gitignoreHeader);
  const tmpPath = path.join(dir, `.${options.tmpPrefix}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  const serialized = `${JSON.stringify(data, null, 2)}\n`;

  fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
  bestEffortChmod(tmpPath, 0o600);

  fs.renameSync(tmpPath, filePath);
  bestEffortChmod(filePath, 0o600);
}

export function removePrivateFileSync(filePath: string): boolean {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return true;
    }
  } catch {
    // File already removed or unreadable
  }
  return false;
}
