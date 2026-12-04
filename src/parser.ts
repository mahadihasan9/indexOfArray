import {
  ArrayNode,
  DeclarationInfo,
  DictEntry,
  ListNode,
  ScalarKind,
  ScalarNode,
  StringNode,
} from './types';

const PYTHON_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
  'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally',
  'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal',
  'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield',
]);

/**
 * Keywords that can never be the type in front of a declaration. When one of
 * these sits directly before an identifier, that identifier is being used
 * (return x, delete x, ...) rather than declared.
 */
const CPP_STATEMENT_KEYWORDS = new Set([
  'return', 'delete', 'throw', 'new', 'case', 'else', 'do', 'goto', 'sizeof',
  'if', 'while', 'for', 'switch', 'catch', 'operator', 'co_return',
  'co_yield', 'co_await', 'break', 'continue', 'typedef', 'using',
  'namespace', 'template', 'explicit', 'friend', 'inline', 'static_assert',
  'decltype', 'alignof', 'alignas', 'noexcept', 'static_cast',
  'dynamic_cast', 'const_cast', 'reinterpret_cast', 'typeid', 'this', 'true',
  'false', 'nullptr', 'override', 'final', 'and', 'or', 'not', 'xor',
  'bitand', 'bitor', 'compl', 'and_eq', 'or_eq', 'xor_eq', 'not_eq',
]);

export function findDeclaration(
  src: string,
  word: string,
  lang: string,
  hoverOffset: number
): DeclarationInfo | undefined {
  if (!word) {
    return undefined;
  }
  if (lang === 'python') {
    if (PYTHON_KEYWORDS.has(word)) {
      return undefined;
    }
    return findPython(src, word, hoverOffset);
  }
  return findCpp(src, word, hoverOffset, lang);
}

function findPython(
  src: string,
  word: string,
  hoverOffset: number
): DeclarationInfo | undefined {
  // name = literal   /   name: Type = literal
  const re = new RegExp(
    `^([ \\t]*)${escapeRegExp(word)}[ \\t]*(?::[^=\\n]*?)?=(?!=)[ \\t]*`,
    'gm'
  );
  const candidates: DeclarationInfo[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(src)) !== null) {
    const nameStart = match.index + match[1].length;
    const initStart = match.index + match[0].length;
    const parsed = parseValue(src, initStart, 'python');
    if (!parsed || !isArrayLike(parsed.node)) {
      continue;
    }
    if (!isPureLiteralEnd(src, parsed.end, 'python')) {
      continue;
    }
    candidates.push({
      name: word,
      typeText: inferPythonType(parsed.node),
      node: parsed.node,
      start: nameStart,
      end: parsed.end,
    });
  }
  return pickCandidate(candidates, hoverOffset);
}

function findCpp(
  src: string,
  word: string,
  hoverOffset: number,
  lang: string
): DeclarationInfo | undefined {
  const re = new RegExp(`\\b${escapeRegExp(word)}\\b`, 'g');
  const candidates: DeclarationInfo[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(src)) !== null) {
    const nameStart = match.index;
    if (!isCppDeclarationContext(src, nameStart)) {
      continue;
    }

    let j = skipWsComments(src, nameStart + word.length, lang);
    const dims: number[] = [];
    while (src[j] === '[') {
      const close = src.indexOf(']', j + 1);
      if (close === -1) {
        break;
      }
      const inside = src.slice(j + 1, close).trim();
      dims.push(/^\d+$/.test(inside) ? parseInt(inside, 10) : NaN);
      j = skipWsComments(src, close + 1, lang);
    }

    let initStart = -1;
    if (src[j] === '=' && src[j + 1] !== '=') {
      initStart = skipWsComments(src, j + 1, lang);
    } else if (src[j] === '{') {
      initStart = j;
    }

    const typeText = extractTypePrefix(src, nameStart, word);

    if (initStart < 0) {
      if (dims.length > 0 && dims.every((d) => Number.isFinite(d))) {
        candidates.push({
          name: word,
          typeText,
          declaredShape: dims,
          declaredDims: dims,
          start: nameStart,
          end: j,
        });
      }
      continue;
    }

    const parsed = parseValue(src, initStart, lang);
    if (!parsed || !isArrayLike(parsed.node)) {
      continue;
    }
    if (!isPureLiteralEnd(src, parsed.end, lang)) {
      continue;
    }

    // Avoid showing `int x = {1};` as an array. Strings are always kept.
    if (
      dims.length === 0 &&
      parsed.node.type === 'list' &&
      !looksLikeContainer(typeText) &&
      !hasMoreThanOneLeaf(parsed.node)
    ) {
      continue;
    }

    candidates.push({
      name: word,
      typeText,
      node: parsed.node,
      declaredDims: dims.length > 0 ? dims : undefined,
      start: nameStart,
      end: parsed.end,
    });
  }
  return pickCandidate(candidates, hoverOffset);
}

function pickCandidate(
  candidates: DeclarationInfo[],
  hoverOffset: number
): DeclarationInfo | undefined {
  if (candidates.length === 0) {
    return undefined;
  }
  const before = candidates.filter((c) => c.start <= hoverOffset);
  if (before.length > 0) {
    const withValues = before
      .filter((c) => c.node)
      .sort((a, b) => b.start - a.start);
    if (withValues.length > 0) {
      return withValues[0];
    }
    return before.slice().sort((a, b) => b.start - a.start)[0];
  }
  const after = candidates.slice().sort((a, b) => a.start - b.start);
  const withValues = after.filter((c) => c.node);
  if (withValues.length > 0) {
    return withValues[0];
  }
  return after[0];
}

function isCppDeclarationContext(src: string, nameStart: number): boolean {
  let i = nameStart - 1;
  while (i >= 0 && (src[i] === ' ' || src[i] === '\t')) {
    i--;
  }
  if (i < 0) {
    return false;
  }
  const c = src[i];
  if (c === '>') {
    return src[i - 1] !== '-';
  }
  if (c === '*' || c === '&') {
    return true;
  }
  if (/[A-Za-z0-9_]/.test(c)) {
    let j = i;
    while (j >= 0 && /[A-Za-z0-9_]/.test(src[j])) {
      j--;
    }
    const previousWord = src.slice(j + 1, i + 1);
    return !CPP_STATEMENT_KEYWORDS.has(previousWord);
  }
  return false;
}

function extractTypePrefix(
  src: string,
  nameStart: number,
  word: string
): string | undefined {
  let i = nameStart - 1;
  let angle = 0;
  while (i >= 0) {
    const c = src[i];
    if (c === '>') {
      angle++;
      i--;
      continue;
    }
    if (c === '<') {
      if (angle > 0) {
        angle--;
        i--;
        continue;
      }
      break;
    }
    if (
      angle === 0 &&
      (c === ';' ||
        c === '{' ||
        c === '}' ||
        c === '\n' ||
        c === '(' ||
        c === ')' ||
        c === ',' ||
        c === '=')
    ) {
      break;
    }
    i--;
  }
  const prefix = src.slice(i + 1, nameStart).trim();
  if (!prefix || prefix === word || prefix.length > 80) {
    return undefined;
  }
  if (!/[A-Za-z_]/.test(prefix)) {
    return undefined;
  }
  return prefix;
}

function looksLikeContainer(typeText?: string): boolean {
  if (!typeText) {
    return false;
  }
  return /\b(vector|array|deque|list|set|map|span|string|queue|stack|valarray|initializer_list|tuple|pair|basic_string)\b/.test(
    typeText
  );
}

function hasMoreThanOneLeaf(node: ArrayNode): boolean {
  if (node.type === 'list') {
    if (node.items.length > 1) {
      return true;
    }
    return node.items.some(hasMoreThanOneLeaf);
  }
  if (node.type === 'dict') {
    return node.entries.length > 1;
  }
  return false;
}

function inferPythonType(node: ArrayNode): string | undefined {
  if (node.type === 'string') {
    return 'str';
  }
  if (node.type === 'dict') {
    return 'dict';
  }
  if (node.type === 'list') {
    if (node.bracket === '()') {
      return 'tuple';
    }
    if (node.bracket === '{}') {
      return 'set';
    }
    return 'list';
  }
  return undefined;
}

function isArrayLike(node: ArrayNode): boolean {
  return node.type === 'list' || node.type === 'dict' || node.type === 'string';
}

function isPureLiteralEnd(src: string, i: number, lang: string): boolean {
  i = skipWsComments(src, i, lang);
  if (i >= src.length) {
    return true;
  }
  const c = src[i];
  return (
    c === ';' ||
    c === ',' ||
    c === ')' ||
    c === ']' ||
    c === '}' ||
    c === '\n'
  );
}

function skipWsComments(src: string, i: number, lang: string): number {
  for (;;) {
    if (i >= src.length) {
      return i;
    }
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
      i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') {
        i++;
      }
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        i++;
      }
      i += 2;
      continue;
    }
    if (lang === 'python' && c === '#') {
      while (i < src.length && src[i] !== '\n') {
        i++;
      }
      continue;
    }
    return i;
  }
}

function parseValue(
  src: string,
  i: number,
  lang: string
): { node: ArrayNode; end: number } | undefined {
  i = skipWsComments(src, i, lang);
  if (i >= src.length) {
    return undefined;
  }
  const c = src[i];
  if (c === '[' || c === '(' || c === '{') {
    return parseBracketed(src, i, lang);
  }
  if (c === '"' || c === "'") {
    return parseStringLiteral(src, i);
  }
  return parseScalar(src, i, lang);
}

function parseBracketed(
  src: string,
  i: number,
  lang: string
): { node: ArrayNode; end: number } {
  const open = src[i];
  const close = open === '[' ? ']' : open === '(' ? ')' : '}';
  const bracket = (open + close) as '[]' | '()' | '{}';
  i++;
  const items: ArrayNode[] = [];
  const entries: DictEntry[] = [];
  let isDict = false;

  for (;;) {
    i = skipWsComments(src, i, lang);
    if (i >= src.length) {
      break;
    }
    if (src[i] === close) {
      i++;
      break;
    }
    const parsed = parseValue(src, i, lang);
    if (!parsed) {
      break;
    }
    i = skipWsComments(src, parsed.end, lang);
    if (open === '{' && src[i] === ':') {
      isDict = true;
      const valueParsed = parseValue(src, i + 1, lang);
      if (!valueParsed) {
        items.push(parsed.node);
        break;
      }
      entries.push({ key: parsed.node, value: valueParsed.node });
      i = skipWsComments(src, valueParsed.end, lang);
    } else {
      items.push(parsed.node);
    }
    if (src[i] === ',') {
      i++;
      continue;
    }
    if (src[i] === close) {
      i++;
      break;
    }
    break;
  }

  if (isDict) {
    return { node: { type: 'dict', entries }, end: i };
  }
  const list: ListNode = { type: 'list', bracket, items };
  return { node: list, end: i };
}

function parseStringLiteral(
  src: string,
  i: number
): { node: StringNode; end: number } {
  const quote = src[i];

  // Python triple-quoted strings.
  if (src[i + 1] === quote && src[i + 2] === quote) {
    const delimiter = quote.repeat(3);
    i += 3;
    let value = '';
    while (i < src.length && !src.startsWith(delimiter, i)) {
      if (src[i] === '\\' && i + 1 < src.length) {
        value += src[i + 1];
        i += 2;
      } else {
        value += src[i];
        i++;
      }
    }
    if (src.startsWith(delimiter, i)) {
      i += 3;
    }
    return { node: { type: 'string', value, quote }, end: i };
  }

  i++;
  let value = '';
  const escapes: Record<string, string> = {
    n: '\n',
    t: '\t',
    r: '\r',
    '0': '\0',
    '\\': '\\',
    '"': '"',
    "'": "'",
    '`': '`',
  };
  while (i < src.length && src[i] !== quote) {
    if (src[i] === '\\' && i + 1 < src.length) {
      const next = src[i + 1];
      value += escapes[next] ?? next;
      i += 2;
    } else {
      value += src[i];
      i++;
    }
  }
  if (src[i] === quote) {
    i++;
  }
  return { node: { type: 'string', value, quote }, end: i };
}

function parseScalar(
  src: string,
  i: number,
  lang: string
): { node: ScalarNode; end: number } {
  const start = i;
  let depth = 0;
  while (i < src.length) {
    const c = src[i];
    if (depth === 0) {
      if (
        c === ',' ||
        c === ']' ||
        c === ')' ||
        c === '}' ||
        c === ';' ||
        c === '\n'
      ) {
        break;
      }
      if (c === '/' && (src[i + 1] === '/' || src[i + 1] === '*')) {
        break;
      }
      if (lang === 'python' && c === '#') {
        break;
      }
    }
    if (c === '[' || c === '(' || c === '{') {
      depth++;
    } else if (c === ']' || c === ')' || c === '}') {
      if (depth === 0) {
        break;
      }
      depth--;
    }
    i++;
  }
  const text = src.slice(start, i).trim();
  return {
    node: { type: 'scalar', kind: classifyScalar(text), text },
    end: i,
  };
}

function classifyScalar(text: string): ScalarKind {
  if (/^(true|false|True|False)$/.test(text)) {
    return 'boolean';
  }
  if (/^(null|nullptr|NULL|None|undefined)$/.test(text)) {
    return 'null';
  }
  if (
    /^[-+]?(0x[0-9a-fA-F]+|\d+(\.\d+)?([eE][-+]?\d+)?)[fFlLuU]*$/.test(text)
  ) {
    return 'number';
  }
  return 'expression';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
