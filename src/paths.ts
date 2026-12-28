/** Paths here are vault paths: `/` separators, no leading slash, and `''` for the vault root. */

export function basename(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function dirname(path: string): string {
  const index = path.lastIndexOf('/');
  return index === -1 ? '' : path.slice(0, index);
}

/** Splits `folder/note.excalidraw.md` into the name `note` and the extension `.excalidraw.md` when it is listed. */
export function splitExtension(name: string, compoundExtensions: readonly string[] = []): { extension: string; stem: string } {
  const lower = name.toLowerCase();
  const compound = compoundExtensions.find((extension) => extension && lower.endsWith(extension.toLowerCase()));
  const index = compound ? name.length - compound.length : name.lastIndexOf('.');
  return index <= 0 ? { extension: '', stem: name } : { extension: name.slice(index), stem: name.slice(0, index) };
}

export function isInFolder(path: string, folder: string): boolean {
  return folder === '' || path.startsWith(`${folder}/`);
}

/** Resolves `.` and `..`. Returns `null` when the path leaves the vault. */
export function join(...parts: string[]): null | string {
  const result: string[] = [];
  for (const segment of parts.join('/').split('/')) {
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment !== '..') {
      result.push(segment);
    } else if (result.pop() === undefined) {
      return null;
    }
  }
  return result.join('/');
}

export function relativePath(fromFolder: string, toPath: string): string {
  const from = fromFolder === '' ? [] : fromFolder.split('/');
  const to = toPath.split('/');
  let common = 0;
  while (common < from.length && common < to.length - 1 && from[common] === to[common]) {
    common++;
  }
  return [...from.slice(common).map(() => '..'), ...to.slice(common)].join('/');
}

/**
 * Matches paths against a list the user typed: a path (which covers everything inside it), a glob with `*`, `**` or `?`,
 * or a `/regular expression/`.
 */
export class PathMatcher {
  private readonly tests: ((path: string) => boolean)[];

  public constructor(entries: readonly string[]) {
    this.tests = entries.map((entry) => entry.trim()).filter(Boolean).map(createTest);
  }

  public get isEmpty(): boolean {
    return this.tests.length === 0;
  }

  public matches(path: string): boolean {
    return this.tests.some((test) => test(path));
  }
}

export function getPathListError(entries: readonly string[]): null | string {
  for (const entry of entries) {
    try {
      createTest(entry.trim());
    } catch {
      return `Invalid regular expression: ${entry}`;
    }
  }
  return null;
}

function createTest(entry: string): (path: string) => boolean {
  const regExpMatch = /^\/(.+)\/([imsu]*)$/s.exec(entry);
  if (regExpMatch) {
    const regExp = new RegExp(regExpMatch[1] ?? '', regExpMatch[2]);
    return (path) => regExp.test(path);
  }
  const isFolderOnly = entry.endsWith('/');
  const plain = entry.replace(/^\/+|\/+$/g, '').normalize('NFC');
  if (/[*?]/.test(plain)) {
    const source = plain.split(/(\*\*\/?|\*|\?)/).map((part) => {
      switch (part) {
        case '*':
          return '[^/]*';
        case '**':
          return '.*';
        case '**/':
          return '(?:.*/)?';
        case '?':
          return '[^/]';
        default:
          return part.replace(/[.+^${}()|[\]\\]/g, String.raw`\$&`);
      }
    }).join('');
    // A glob without a slash matches a name at any depth, as in `.gitignore`.
    const prefix = plain.includes('/') ? '' : '(?:.*/)?';
    const regExp = new RegExp(`^${prefix}${source}${isFolderOnly ? '/' : '(?:/|$)'}`, 'i');
    return (path) => regExp.test(path);
  }
  const lower = plain.toLowerCase();
  return (path) => lower === '' || path.toLowerCase() === lower || path.toLowerCase().startsWith(`${lower}/`);
}
