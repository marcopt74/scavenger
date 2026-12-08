/**
 * Single source of truth for file-extension language inference across the static indexer,
 * Code Peek API, and interactive Walkthrough builder.
 */

export interface LanguageMetadata {
  /** Normalized lowercase syntax identifier (used by highlighters & API responses). */
  id: string;
  /** Human-readable display label (used in Knowledge Map indexing). */
  display: string;
  /** Whether the file is treated as source code for symbol/import extraction. */
  isCode: boolean;
}

const LANGUAGE_TABLE: Readonly<Record<string, LanguageMetadata>> = {
  '.ts': { id: 'typescript', display: 'TypeScript', isCode: true },
  '.tsx': { id: 'typescript', display: 'TypeScript (React)', isCode: true },
  '.mts': { id: 'typescript', display: 'TypeScript', isCode: true },
  '.cts': { id: 'typescript', display: 'TypeScript', isCode: true },
  '.js': { id: 'javascript', display: 'JavaScript', isCode: true },
  '.jsx': { id: 'javascript', display: 'JavaScript (React)', isCode: true },
  '.mjs': { id: 'javascript', display: 'JavaScript (ESM)', isCode: true },
  '.cjs': { id: 'javascript', display: 'JavaScript (CJS)', isCode: true },
  '.py': { id: 'python', display: 'Python', isCode: true },
  '.go': { id: 'go', display: 'Go', isCode: true },
  '.rs': { id: 'rust', display: 'Rust', isCode: true },
  '.java': { id: 'java', display: 'Java', isCode: true },
  '.kt': { id: 'kotlin', display: 'Kotlin', isCode: true },
  '.rb': { id: 'ruby', display: 'Ruby', isCode: true },
  '.php': { id: 'php', display: 'PHP', isCode: true },
  '.cs': { id: 'csharp', display: 'C#', isCode: true },
  '.cpp': { id: 'cpp', display: 'C++', isCode: true },
  '.c': { id: 'c', display: 'C', isCode: true },
  '.h': { id: 'c', display: 'C/C++ Header', isCode: true },
  '.swift': { id: 'swift', display: 'Swift', isCode: true },
  '.json': { id: 'json', display: 'JSON', isCode: false },
  '.yaml': { id: 'yaml', display: 'YAML', isCode: false },
  '.yml': { id: 'yaml', display: 'YAML', isCode: false },
  '.toml': { id: 'toml', display: 'TOML', isCode: false },
  '.md': { id: 'markdown', display: 'Markdown', isCode: false },
  '.mdx': { id: 'markdown', display: 'Markdown', isCode: false },
  '.css': { id: 'css', display: 'CSS', isCode: false },
  '.scss': { id: 'css', display: 'SCSS', isCode: false },
  '.html': { id: 'html', display: 'HTML', isCode: false },
  '.sql': { id: 'sql', display: 'SQL', isCode: false },
  '.sh': { id: 'shell', display: 'Shell', isCode: false },
  '.bash': { id: 'shell', display: 'Shell', isCode: false },
  '.zsh': { id: 'shell', display: 'Shell', isCode: false },
};

function extractExtension(filePath: string): string {
  const lastSlash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  const base = lastSlash >= 0 ? filePath.slice(lastSlash + 1) : filePath;
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return '';
  return base.slice(dot).toLowerCase();
}

export function getLanguageMetadataByExt(ext: string): LanguageMetadata | undefined {
  return LANGUAGE_TABLE[ext.toLowerCase()];
}

export function isCodeExtension(ext: string): boolean {
  return LANGUAGE_TABLE[ext.toLowerCase()]?.isCode === true;
}

export function inferDisplayLanguage(filePath: string): string {
  const ext = extractExtension(filePath);
  return LANGUAGE_TABLE[ext]?.display ?? 'Other';
}

export function inferLanguageId(filePath: string, indexedLanguage?: string): string {
  if (indexedLanguage && indexedLanguage.trim()) {
    return indexedLanguage.trim();
  }
  const ext = extractExtension(filePath);
  return LANGUAGE_TABLE[ext]?.id ?? 'text';
}
