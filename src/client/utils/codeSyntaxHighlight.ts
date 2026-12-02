export type CodeTokenType =
  | 'plain'
  | 'keyword'
  | 'string'
  | 'comment'
  | 'number'
  | 'type'
  | 'fn'
  | 'operator'
  | 'punct';

export interface CodeToken {
  type: CodeTokenType;
  value: string;
}

const JS_TS_KEYWORDS = new Set([
  'import', 'from', 'export', 'default', 'as', 'const', 'let', 'var', 'function',
  'async', 'await', 'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case',
  'break', 'continue', 'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends',
  'implements', 'interface', 'type', 'enum', 'namespace', 'public', 'private',
  'protected', 'readonly', 'static', 'typeof', 'keyof', 'in', 'of', 'instanceof',
  'true', 'false', 'null', 'undefined', 'void', 'never', 'unknown', 'any',
]);

const PY_KEYWORDS = new Set([
  'import', 'from', 'as', 'def', 'async', 'await', 'return', 'if', 'elif', 'else',
  'for', 'while', 'break', 'continue', 'try', 'except', 'finally', 'raise', 'with',
  'class', 'pass', 'yield', 'lambda', 'in', 'is', 'not', 'and', 'or', 'True', 'False', 'None',
]);

const GO_KEYWORDS = new Set([
  'package', 'import', 'func', 'return', 'if', 'else', 'for', 'range', 'switch',
  'case', 'default', 'break', 'continue', 'go', 'defer', 'select', 'chan', 'struct',
  'interface', 'type', 'var', 'const', 'map', 'true', 'false', 'nil', 'error',
]);

const RUST_KEYWORDS = new Set([
  'use', 'mod', 'pub', 'fn', 'let', 'mut', 'const', 'static', 'struct', 'enum',
  'impl', 'trait', 'type', 'where', 'for', 'in', 'loop', 'while', 'if', 'else',
  'match', 'return', 'async', 'await', 'move', 'ref', 'self', 'Self', 'crate',
  'super', 'true', 'false', 'Some', 'None', 'Ok', 'Err',
]);

const SQL_KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
  'CREATE', 'TABLE', 'ALTER', 'DROP', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'ON', 'AS',
  'ORDER', 'BY', 'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'AND', 'OR', 'NOT', 'NULL',
  'IN', 'IS', 'DISTINCT', 'UNION', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END',
]);

const BASH_KEYWORDS = new Set([
  'if', 'then', 'else', 'elif', 'fi', 'for', 'do', 'done', 'while', 'case', 'esac',
  'in', 'function', 'export', 'local', 'return', 'exit', 'echo', 'cd', 'pnpm', 'npm', 'git',
]);

export function normalizeCodeLanguage(lang?: string): string {
  const raw = (lang ?? '').trim().toLowerCase().replace(/^language-/, '');
  if (!raw) return 'text';
  if (raw === 'ts' || raw === 'tsx' || raw === 'mts' || raw === 'cts' || raw === 'typescript') {
    return 'typescript';
  }
  if (raw === 'js' || raw === 'jsx' || raw === 'mjs' || raw === 'cjs' || raw === 'javascript') {
    return 'javascript';
  }
  if (raw === 'py' || raw === 'python') return 'python';
  if (raw === 'go' || raw === 'golang') return 'go';
  if (raw === 'rs' || raw === 'rust') return 'rust';
  if (raw === 'json' || raw === 'jsonc') return 'json';
  if (raw === 'yml' || raw === 'yaml') return 'yaml';
  if (raw === 'sh' || raw === 'bash' || raw === 'zsh' || raw === 'shell') return 'bash';
  if (raw === 'sql') return 'sql';
  if (raw === 'css' || raw === 'scss' || raw === 'less') return 'css';
  return raw;
}

function getKeywordSet(lang: string): Set<string> | null {
  switch (lang) {
    case 'typescript':
    case 'javascript':
      return JS_TS_KEYWORDS;
    case 'python':
      return PY_KEYWORDS;
    case 'go':
      return GO_KEYWORDS;
    case 'rust':
      return RUST_KEYWORDS;
    case 'sql':
      return SQL_KEYWORDS;
    case 'bash':
      return BASH_KEYWORDS;
    case 'json':
      return new Set(['true', 'false', 'null']);
    case 'yaml':
      return new Set(['true', 'false', 'null', 'yes', 'no']);
    default:
      return null;
  }
}

function pushToken(tokens: CodeToken[], type: CodeTokenType, value: string): void {
  if (!value) return;
  const last = tokens[tokens.length - 1];
  if (last && last.type === type) {
    last.value += value;
  } else {
    tokens.push({ type, value });
  }
}

/**
 * Lossless, zero-dependency single-line syntax tokenizer.
 * Guarantees `tokens.map(t => t.value).join('') === line`.
 */
export function tokenizeCodeLine(line: string, language?: string): CodeToken[] {
  if (!line) return [];
  const lang = normalizeCodeLanguage(language);
  const keywords = getKeywordSet(lang);
  const usesHashComment = lang === 'python' || lang === 'bash' || lang === 'yaml';
  const usesDashComment = lang === 'sql';
  const usesSlashComment =
    lang === 'typescript' ||
    lang === 'javascript' ||
    lang === 'go' ||
    lang === 'rust' ||
    lang === 'css' ||
    lang === 'json';

  const tokens: CodeToken[] = [];
  let i = 0;

  while (i < line.length) {
    const ch = line[i];

    // Line comments
    if (usesSlashComment && ch === '/' && line[i + 1] === '/') {
      pushToken(tokens, 'comment', line.slice(i));
      break;
    }
    if (usesSlashComment && ch === '/' && line[i + 1] === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end !== -1) {
        pushToken(tokens, 'comment', line.slice(i, end + 2));
        i = end + 2;
        continue;
      }
      pushToken(tokens, 'comment', line.slice(i));
      break;
    }
    if (usesHashComment && ch === '#') {
      pushToken(tokens, 'comment', line.slice(i));
      break;
    }
    if (usesDashComment && ch === '-' && line[i + 1] === '-') {
      pushToken(tokens, 'comment', line.slice(i));
      break;
    }

    // Strings ('...', "...", `...`)
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j += 1;
          break;
        }
        j += 1;
      }
      pushToken(tokens, 'string', line.slice(i, j));
      i = j;
      continue;
    }

    // Whitespace
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /\s/.test(line[j])) j++;
      pushToken(tokens, 'plain', line.slice(i, j));
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      const numMatch = line.slice(i).match(/^(?:0x[0-9a-fA-F_]+|[0-9][0-9_]*(?:\.[0-9_]+)?)/);
      if (numMatch) {
        pushToken(tokens, 'number', numMatch[0]);
        i += numMatch[0].length;
        continue;
      }
    }

    // Identifiers, keywords, types, and function calls
    if (/[A-Za-z_$]/.test(ch)) {
      const idMatch = line.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$-]*/);
      if (idMatch) {
        const word = idMatch[0];
        const nextChar = line[i + word.length];
        const isSqlMatch = lang === 'sql' && keywords?.has(word.toUpperCase());
        const isKw = isSqlMatch || Boolean(keywords?.has(word));

        if (isKw) {
          pushToken(tokens, 'keyword', word);
        } else if (nextChar === '(') {
          pushToken(tokens, 'fn', word);
        } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word) && word.length > 1) {
          pushToken(tokens, 'type', word);
        } else {
          pushToken(tokens, 'plain', word);
        }
        i += word.length;
        continue;
      }
    }

    // Operators
    if (/[=<>!+\-*/%&|^~?:]/.test(ch)) {
      const opMatch = line.slice(i).match(/^(?:===|!==|=>|->|<=|>=|&&|\|\||\?\?|[=<>!+\-*/%&|^~?:]+)/);
      if (opMatch) {
        pushToken(tokens, 'operator', opMatch[0]);
        i += opMatch[0].length;
        continue;
      }
    }

    // Punctuation
    if (/[(){}[\].,;]/.test(ch)) {
      pushToken(tokens, 'punct', ch);
      i += 1;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  return tokens;
}
