/**
 * Paths that are not links, and that Obsidian does not update: `<img src="a/image.png">`, `cover: a/image.png`, and
 * `file.inFolder("a")` in a base. Only a path that is the whole value is found, so that ordinary text is never changed.
 */

export type PlainPathKind = 'base-file' | 'base-folder' | 'html' | 'property';

export interface PlainPath {
  readonly end: number;
  readonly kind: PlainPathKind;
  readonly start: number;
  /** The path as it is written, without quotes. */
  readonly text: string;
}

const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?\r?\n)---[ \t]*(?:\r?\n|$)/;
const PROPERTY_VALUE = /^([ \t]*(?:-[ \t]+)*(?:[^\s:"'#[\]{}-][^:\n"']*:[ \t]+)?)(?:"([^"\\\n]+)"|'([^'\n]+)'|([^\s"'#&*!|>%@`[\]{}][^\n]*?))[ \t]*\r?$/gm;
const TAG = /<[a-z][a-z\d]*\s(?:"[^"]*"|'[^']*'|[^"'<>])*>/gi;
const PATH_ATTRIBUTE = /(\s(?:data|href|poster|src)\s*=\s*)(?:"([^"\n]+)"|'([^'\n]+)')/gi;
const BASE_PATH = /(\b(?:hasLink|inFolder|link)\(\s*|\bfile\.(?:folder|path)\s*[!=]=\s*)(?:"([^"\\\n]+)"|'([^'\\\n]+)')/g;
const CODE_BLOCK = /^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)*(`{3,}(?!.*`)|~{3,})([^\n]*)[\s\S]*?(?:^[ \t>]*\1[`~]*[ \t\r]*$|$(?![\s\S]))/gm;
const URL_START = /^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i;

/** The paths in the order they are written. */
export function findPlainPaths(content: string, isBase: boolean): PlainPath[] {
  if (isBase) {
    return findBasePaths(content, 0);
  }
  const result: PlainPath[] = [];
  const frontmatter = FRONTMATTER.exec(content);
  const bodyStart = frontmatter?.[0].length ?? 0;
  if (frontmatter?.[1] !== undefined) {
    const start = frontmatter[0].indexOf('\n') + 1;
    for (const match of frontmatter[1].matchAll(PROPERTY_VALUE)) {
      add(result, 'property', start + match.index, match);
    }
  }
  let position = bodyStart;
  const body = content.slice(bodyStart);
  for (const block of body.matchAll(CODE_BLOCK)) {
    const start = bodyStart + block.index;
    result.push(...findHtmlPaths(content.slice(position, start), position));
    // Other code is an example, or belongs to another plugin.
    if (/^\s*base\b/.test(block[2] ?? '')) {
      result.push(...findBasePaths(block[0], start));
    }
    position = start + block[0].length;
  }
  result.push(...findHtmlPaths(content.slice(position), position));
  return result;
}

/** Replaces the paths for which there is a new one. */
export function replacePlainPaths(content: string, paths: readonly PlainPath[], newTexts: readonly (null | string)[]): string {
  let result = '';
  let position = 0;
  for (const [index, { end, start }] of paths.entries()) {
    const newText = newTexts[index];
    if (newText !== null && newText !== undefined) {
      result += content.slice(position, start) + newText;
      position = end;
    }
  }
  return result + content.slice(position);
}

export function decodePlainPath({ kind, text }: PlainPath): string {
  if (kind !== 'html') {
    return text;
  }
  const plain = text.replaceAll('&quot;', '"').replaceAll('&#39;', '\'').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  try {
    return decodeURIComponent(plain);
  } catch {
    return plain;
  }
}

/** Writes the path the way the old one is written, or returns `null` when it cannot be written there. */
export function encodePlainPath(path: string, { kind, text }: PlainPath): null | string {
  if (kind === 'html') {
    const isEncoded = /%[\da-f]{2}/i.test(text);
    return path
      .replace(isEncoded ? /[%"'<>#?& ]/g : /[%"'<>#?&]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
  }
  // In YAML and in formulas these would need escaping, or change the meaning of the text.
  return /["'\\\n]|: | #|^[-?:,[\]{}#&*!|>%@`\s]/.test(path) ? null : path;
}

function add(result: PlainPath[], kind: PlainPathKind, offset: number, match: RegExpMatchArray): void {
  const text = match[2] ?? match[3] ?? match[4] ?? '';
  if (URL_START.test(text) || text.includes('[[')) {
    return;
  }
  const start = offset + (match[1]?.length ?? 0) + (match[4] === undefined ? 1 : 0);
  result.push({ end: start + text.length, kind, start, text });
}

function findBasePaths(content: string, offset: number): PlainPath[] {
  const result: PlainPath[] = [];
  for (const match of content.matchAll(BASE_PATH)) {
    add(result, /inFolder|folder/.test(match[1] ?? '') ? 'base-folder' : 'base-file', offset + match.index, match);
  }
  return result;
}

function findHtmlPaths(content: string, offset: number): PlainPath[] {
  const result: PlainPath[] = [];
  for (const tag of content.matchAll(TAG)) {
    const before = content.slice(content.lastIndexOf('\n', tag.index) + 1, tag.index);
    // An odd number of backticks means that the tag is inside inline code.
    if ((before.match(/`/g)?.length ?? 0) % 2 === 1) {
      continue;
    }
    for (const match of tag[0].matchAll(PATH_ATTRIBUTE)) {
      add(result, 'html', offset + tag.index + match.index, match);
    }
  }
  return result;
}
