import type { App, CachedMetadata, TFile } from 'obsidian';

import { formatLinkText, type LinkText, parseLinkText } from './link-text.ts';
import { basename, dirname, join, relativePath } from './paths.ts';

const CACHE_RETRY_COUNT = 50;
const CACHE_RETRY_DELAY = 100;

/** How a link names its file. It decides what the link must look like after the file or its note moved. */
export type PathStyle = 'absolute' | 'obsidian' | 'relative' | 'root';

export interface Ref {
  readonly displayText: string;
  readonly isEmbed: boolean;
  /** The property the link is in, or `null` for a link in the text. */
  readonly key: null | string;
  readonly line: number;
  readonly link: string;
  readonly original: string;
  readonly range: { readonly end: number; readonly start: number } | null;
}

/** Links and embeds in the order they are written, then the links in properties. */
export function getRefs(cache: CachedMetadata | null): Ref[] {
  if (!cache) {
    return [];
  }
  const inText = [
    ...(cache.links ?? []).map((link) => ({ isEmbed: false, link })),
    ...(cache.embeds ?? []).map((link) => ({ isEmbed: true, link }))
  ].map(({ isEmbed, link }): Ref => ({
    displayText: link.displayText ?? '',
    isEmbed,
    key: null,
    line: link.position.start.line + 1,
    link: link.link,
    original: link.original,
    range: { end: link.position.end.offset, start: link.position.start.offset }
  })).sort((a, b) => (a.range?.start ?? 0) - (b.range?.start ?? 0));
  const inProperties = (cache.frontmatterLinks ?? []).map((link): Ref => ({
    displayText: link.displayText ?? '',
    isEmbed: false,
    key: link.key,
    line: 0,
    link: link.link,
    original: link.original,
    range: null
  }));
  return [...inText, ...inProperties];
}

const linkNames = new WeakMap<CachedMetadata, ReadonlySet<string>>();

/** What `getLinkNames` holds for a link to this path. */
export function getLinkName(path: string): string {
  return basename(path).normalize('NFC').toLowerCase().replace(/\.md$/, '');
}

/** The names of the files that a note links to. A quick way to skip the notes that cannot link to a file. */
export function getLinkNames(cache: CachedMetadata | null): ReadonlySet<string> {
  if (!cache) {
    return new Set();
  }
  let names = linkNames.get(cache);
  if (!names) {
    names = new Set(getRefs(cache).map((ref) => getLinkName(parseLinkText(ref.original)?.path ?? ref.link)));
    linkNames.set(cache, names);
  }
  return names;
}

/** The file a link opens in Obsidian, or `null` for a broken link or one that points into its own note. */
export function resolveRef(app: App, ref: Ref, sourcePath: string): null | TFile {
  const parsed = parseLinkText(ref.original);
  const path = parsed ? parsed.path : ref.link.replace(/#.*$/s, '');
  return path === '' ? null : resolvePath(app, path, sourcePath, parsed?.isWiki ?? true);
}

export function resolvePath(app: App, path: string, sourcePath: string, isWiki: boolean): null | TFile {
  // A Markdown link means its path first, as in any other editor. A wikilink means whatever Obsidian finds.
  return (isWiki ? null : getExactTarget(app, path, sourcePath)) ?? app.metadataCache.getFirstLinkpathDest(path, sourcePath);
}

/** The file a written path leads to by itself, without Obsidian's search by name. */
export function getExactTarget(app: App, path: string, sourcePath: string): null | TFile {
  const fullPath = path.startsWith('/') ? join(path) : join(dirname(sourcePath), path);
  if (fullPath === null || fullPath === '') {
    return null;
  }
  return app.vault.getFileByPath(fullPath) ?? app.vault.getFileByPath(`${fullPath}.md`);
}

export function getPathStyle(app: App, link: LinkText, sourcePath: string, target: TFile): PathStyle {
  if (link.path.startsWith('/')) {
    return 'root';
  }
  const isRelative = getExactTarget(app, link.path, sourcePath) === target;
  if (isRelative) {
    // `[[note]]` next to `note.md` is a relative path only by accident, unless the vault uses relative links.
    const isDeliberate = !link.isWiki || /^\.\.?\//.test(link.path) || app.vault.getConfig('newLinkFormat') === 'relative';
    return isDeliberate ? 'relative' : 'obsidian';
  }
  return link.path === target.path || `${link.path}.md` === target.path ? 'absolute' : 'obsidian';
}

export function getLinkPath(app: App, params: { isWiki: boolean; sourcePath: string; style: PathStyle; target: TFile }): string {
  const { isWiki, sourcePath, style, target } = params;
  const targetPath = isWiki && target.extension === 'md' ? target.path.replace(/\.md$/i, '') : target.path;
  switch (style) {
    case 'absolute':
      return targetPath;
    case 'relative':
      return relativePath(dirname(sourcePath), targetPath);
    case 'root':
      return `/${targetPath}`;
    default: {
      const format = app.vault.getConfig('newLinkFormat');
      if (format === 'relative') {
        return relativePath(dirname(sourcePath), targetPath);
      }
      return format === 'absolute' ? targetPath : app.metadataCache.fileToLinktext(target, sourcePath, isWiki);
    }
  }
}

/**
 * Rewrites links in one Markdown note. `convert` returns the new text of a link, or `null` to keep it.
 * Nothing is written while Obsidian's index does not match the file, because then the positions would be wrong.
 */
export async function editRefs(app: App, note: TFile, convert: (ref: Ref, index: number, refs: readonly Ref[]) => null | string): Promise<number> {
  for (let attempt = 0; attempt < CACHE_RETRY_COUNT; attempt++) {
    if (app.vault.getFileByPath(note.path) !== note) {
      return 0;
    }
    const content = await app.vault.read(note);
    const cache = app.metadataCache.getFileCache(note);
    const refs = getRefs(cache);
    if (!cache || !isCurrent(content, cache, refs)) {
      await sleep(CACHE_RETRY_DELAY);
      continue;
    }

    const changes = refs.map((ref, index) => ({ newText: convert(ref, index, refs), ref }))
      .filter((change): change is { newText: string; ref: Ref } => change.newText !== null && change.newText !== change.ref.original);
    if (changes.length === 0) {
      return 0;
    }
    const newContent = applyChanges(content, cache.frontmatterPosition?.end.offset ?? 0, changes);
    // The type is explicit because TypeScript does not see the change in the callback.
    let isWritten = false as boolean;
    await app.vault.process(note, (current) => {
      isWritten = current === content;
      return isWritten ? newContent : current;
    });
    if (isWritten) {
      return changes.length;
    }
  }
  console.warn(`Consistent Attachments and Links: the links of ${note.path} were not updated, because Obsidian has not indexed the note.`);
  return 0;
}

export function applyChanges(content: string, frontmatterEnd: number, changes: readonly { newText: string; ref: Ref }[]): string {
  let result = content;
  const inText = changes.filter(({ ref }) => ref.range).sort((a, b) => (b.ref.range?.start ?? 0) - (a.ref.range?.start ?? 0));
  for (const { newText, ref } of inText) {
    if (ref.range) {
      result = result.slice(0, ref.range.start) + newText + result.slice(ref.range.end);
    }
  }
  return replaceInFrontmatter(result.slice(0, frontmatterEnd), changes.filter(({ ref }) => !ref.range)) + result.slice(frontmatterEnd);
}

/** Replaces all links in one pass, so that a new link is not taken for another old one, and keeps quoted text valid. */
function replaceInFrontmatter(frontmatter: string, changes: readonly { newText: string; ref: Ref }[]): string {
  if (changes.length === 0) {
    return frontmatter;
  }
  const replacements = new Map<string, string>();
  for (const { newText, ref: { original } } of changes) {
    const inSingleQuotes = (text: string): string => `'${text.replaceAll('\'', '\'\'')}'`;
    replacements.set(JSON.stringify(original), JSON.stringify(newText)).set(inSingleQuotes(original), inSingleQuotes(newText)).set(original, newText);
  }
  const keys = [...replacements.keys()].sort((a, b) => b.length - a.length).map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`));
  return frontmatter.replace(new RegExp(keys.join('|'), 'g'), (match, offset: number) => {
    const newText = replacements.get(match) ?? match;
    const before = frontmatter.slice(frontmatter.lastIndexOf('\n', offset) + 1, offset);
    // A quote inside quoted text would end it, and the properties could not be read any more.
    return !/^["']/.test(match) && /["']/.test(before) && /["']/.test(newText) ? match : newText;
  });
}

export function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

function isCurrent(content: string, cache: CachedMetadata, refs: readonly Ref[]): boolean {
  return refs.every((ref) => !ref.range || content.slice(ref.range.start, ref.range.end) === ref.original)
    && (cache.sections?.at(-1)?.position.end.offset ?? 0) <= content.length;
}

interface ExpectedLink {
  /** Whether the path is the shortest relative one. Then it must be so after the move too, not merely lead to the file. */
  readonly isExact: boolean;
  readonly style: PathStyle;
  readonly target: TFile;
}

/** Remembers where links lead before files move, and repairs the links that lead elsewhere afterwards. */
export class LinkSnapshot {
  private readonly app: App;
  private readonly notes = new Map<TFile, (ExpectedLink | null)[]>();

  /**
   * Covers the links to the given files and the links inside them.
   * @param isThorough - Also finds the links that Obsidian itself cannot follow, such as those to a file with `#` in its name.
   */
  public constructor(app: App, files: Iterable<TFile>, isThorough = false) {
    this.app = app;
    const paths = new Set([...files].map((file) => file.path));
    const names = new Set([...paths].map(getLinkName));
    for (const source of app.vault.getMarkdownFiles()) {
      const isMoving = paths.has(source.path);
      const targets = Object.keys(app.metadataCache.resolvedLinks[source.path] ?? {});
      // The names are compared too, because Obsidian may take a Markdown link for one to another file, or not follow it.
      const isNamed = (): boolean => [...getLinkNames(app.metadataCache.getFileCache(source))].some((name) => names.has(name));
      if (!isThorough && !isMoving && !targets.some((target) => paths.has(target)) && !isNamed()) {
        continue;
      }
      const expected = getRefs(app.metadataCache.getFileCache(source)).map((ref) => {
        const link = parseLinkText(ref.original);
        const target = link && resolveRef(app, ref, source.path);
        if (!link || !target || (!isMoving && !paths.has(target.path))) {
          return null;
        }
        const style = getPathStyle(app, link, source.path, target);
        const isExact = style === 'relative' && link.path === getLinkPath(app, { isWiki: link.isWiki, sourcePath: source.path, style, target });
        return { isExact, style, target };
      });
      this.notes.set(source, expected);
    }
  }

  /** @param renamed - Set when display text that repeats the old name of the target must follow the new name. */
  public async repair(renamed?: { oldName: string; target: TFile }): Promise<void> {
    for (const [source, expected] of this.notes) {
      await editRefs(this.app, source, (ref, index, refs) => {
        const link = parseLinkText(ref.original);
        const wanted = expected[index];
        // A different number of links means that the note was edited meanwhile, so the positions no longer pair up.
        if (!link || !wanted || refs.length !== expected.length || !wanted.target.parent) {
          return null;
        }
        const text = renamed?.target === wanted.target && link.text === renamed.oldName ? renamed.target.basename : link.text;
        const isValid = wanted.style === 'relative' || wanted.style === 'root'
          ? getExactTarget(this.app, link.path, source.path) === wanted.target
          : resolvePath(this.app, link.path, source.path, link.isWiki) === wanted.target;
        const path = isValid && !wanted.isExact ? link.path : getLinkPath(this.app, { isWiki: link.isWiki, sourcePath: source.path, style: wanted.style, target: wanted.target });
        return path === link.path && text === link.text ? null : formatLinkText({ ...link, path, text });
      });
    }
  }
}
