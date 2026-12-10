/** Token kinds the linker cares about. Everything else is `punct`. */
export type TokenKind = 'ws' | 'nl' | 'comment' | 'ident' | 'num' | 'punct' | 'pp' | 'ph';

/** A GLSL token. `ph` is a linker placeholder such as `$p` or `$fn` (value includes `$`). */
export interface Token {
  readonly kind: TokenKind;
  readonly value: string;
  /** 1-based line of the token's first character. */
  readonly line: number;
}

const isIdStart = (c: string) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
const isId = (c: string) => isIdStart(c) || (c >= '0' && c <= '9');
const isDigit = (c: string) => c >= '0' && c <= '9';

/**
 * Split GLSL ES 3.00 source into tokens. Comments and preprocessor lines are kept whole so
 * the linker never rewrites placeholders inside them (glsl-linker spec, step 2).
 */
export function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  let line = 1;
  let lineStart = true;
  const push = (kind: TokenKind, value: string) => {
    out.push({ kind, value, line });
    for (const ch of value) if (ch === '\n') line++;
  };
  while (i < src.length) {
    const c = src[i] as string;
    if (c === '\n') {
      push('nl', c);
      i++;
      lineStart = true;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      let j = i + 1;
      while (j < src.length && (src[j] === ' ' || src[j] === '\t' || src[j] === '\r')) j++;
      push('ws', src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '#' && lineStart) {
      let j = i;
      while (j < src.length && src[j] !== '\n') j++;
      push('pp', src.slice(i, j));
      i = j;
      continue;
    }
    lineStart = false;
    if (c === '/' && src[i + 1] === '/') {
      let j = i;
      while (j < src.length && src[j] !== '\n') j++;
      push('comment', src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const j = end < 0 ? src.length : end + 2;
      push('comment', src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '$' && isIdStart(src[i + 1] ?? '')) {
      let j = i + 2;
      while (j < src.length && isId(src[j] as string)) j++;
      push('ph', src.slice(i, j));
      i = j;
      continue;
    }
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < src.length && isId(src[j] as string)) j++;
      push('ident', src.slice(i, j));
      i = j;
      continue;
    }
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] ?? ''))) {
      let j = i + 1;
      while (j < src.length && (isId(src[j] as string) || src[j] === '.')) j++;
      push('num', src.slice(i, j));
      i = j;
      continue;
    }
    push('punct', c);
    i++;
  }
  return out;
}
