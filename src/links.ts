import type { App, CachedMetadata, TFile } from 'obsidian';

import { decodePath, encodePath, formatLinkText, type LinkText, parseLinkText } from './link-text.ts';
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
  const found = app.metadataCache.getFirstLinkpathDest(path, sourcePath);
  // A wikilink means whatever Obsidian finds. A Markdown link means the path from its note first, as in any other editor.
  const exact = isWiki ? null : getExactTarget(app, path, sourcePath);
  if (!exact || !found || exact === found) {
    return exact ?? found;
  }
  // Unless Obsidian was set to write paths from the root of the vault, and there is a file at that path too.
  const isFromRoot = !/^\.\.?\//.test(path) && app.vault.getConfig('newLinkFormat') !== 'relative' && isAt(found, join(path));
  return isFromRoot ? found : exact;
}

function isAt(file: TFile, path: null | string): boolean {
  return path !== null && (file.path === path || file.path === `${path}.md`);
}

/** Whether the written path leads to the file by itself, from the note or from the root of the vault, and not because Obsidian found the name. */
export function isExactPath(app: App, path: string, sourcePath: string, target: TFile): boolean {
  return getExactTarget(app, path, sourcePath) === target || isAt(target, join(path));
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
  const path = getStyledPath(app, params);
  if (!path.includes('#')) {
    return path;
  }
  // Obsidian takes what follows a `#` for a heading, even an encoded one, so a path through such a folder leads nowhere.
  const segments = path.slice(path.lastIndexOf('#') + 1).split('/').slice(1);
  for (let index = segments.length - 1; index >= 0; index--) {
    // Obsidian finds a file by the end of its path.
    const shortPath = segments.slice(index).join('/');
    if (app.metadataCache.getFirstLinkpathDest(shortPath, params.sourcePath) === params.target) {
      return shortPath;
    }
  }
  // A namesake may be closer. Inside the same folder, the path from the note does not need the `#`.
  const targetPath = params.isWiki && params.target.extension === 'md' ? params.target.path.replace(/\.md$/i, '') : params.target.path;
  const relative = getRelativePath(app, params.sourcePath, targetPath, params.target);
  return !relative.includes('#') && app.metadataCache.getFirstLinkpathDest(relative, params.sourcePath) === params.target ? relative : path;
}

function getStyledPath(app: App, params: { isWiki: boolean; sourcePath: string; style: PathStyle; target: TFile }): string {
  const { isWiki, sourcePath, style, target } = params;
  const targetPath = isWiki && target.extension === 'md' ? target.path.replace(/\.md$/i, '') : target.path;
  switch (style) {
    case 'absolute':
      return targetPath;
    case 'relative':
      return getRelativePath(app, sourcePath, targetPath, target);
    case 'root':
      return `/${targetPath}`;
    default: {
      const format = app.vault.getConfig('newLinkFormat');
      if (format === 'relative') {
        return getRelativePath(app, sourcePath, targetPath, target);
      }
      return format === 'absolute' ? targetPath : app.metadataCache.fileToLinktext(target, sourcePath, isWiki);
    }
  }
}

/** Obsidian tries a path from the root of the vault first, unless it starts with a dot. */
function getRelativePath(app: App, sourcePath: string, targetPath: string, target: TFile): string {
  const path = relativePath(dirname(sourcePath), targetPath);
  const isTaken = !path.startsWith('../') && !path.includes('#') && app.metadataCache.getFirstLinkpathDest(path, sourcePath) !== target;
  return isTaken && app.metadataCache.getFirstLinkpathDest(`./${path}`, sourcePath) === target ? `./${path}` : path;
}

/**
 * Rewrites links in one Markdown note. `convert` returns the new text of a link, or `null` to keep it.
 * Nothing is written while Obsidian's index does not match the file, because then the positions would be wrong.
 */
export async function editRefs(app: App, note: TFile, convert: (ref: Ref, index: number, refs: readonly Ref[], content: string) => null | string): Promise<number> {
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

    const changes = refs.map((ref, index) => ({ newText: convert(ref, index, refs, content), ref }))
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

/** Whether the link is in a table, where a `|` starts a new cell. */
export function isInTable(app: App, ref: Ref, note: TFile, content: string): boolean {
  const { end, start } = ref.range ?? { end: 0, start: 0 };
  const lineEnd = content.indexOf('\n', end);
  // Obsidian lists only the outermost blocks, so a table in a callout is known by its line.
  const rest = content.slice(content.lastIndexOf('\n', start - 1) + 1, start) + content.slice(end, lineEnd === -1 ? content.length : lineEnd);
  return rest.replace(/!?\[\[[^\]\n]*\]\]/g, '').includes('|')
    || (app.metadataCache.getFileCache(note)?.sections?.some(({ position, type }) => type === 'table' && position.start.offset <= start && start < position.end.offset) ?? false);
}

export function applyChanges(content: string, frontmatterEnd: number, changes: readonly { newText: string; ref: Ref }[]): string {
  const inText = changes.flatMap(({ newText, ref: { original, range } }) => range ? [{ ...range, newText, original }] : []);
  const result = applyTextChanges(content, 0, inText);
  return replaceInFrontmatter(result.slice(0, frontmatterEnd), changes.filter(({ ref }) => !ref.range)) + result.slice(frontmatterEnd);
}

interface TextChange {
  readonly end: number;
  readonly newText: string;
  readonly original: string;
  readonly start: number;
}

/** Links can contain links: `[![](small.png)](big.png)`. The inner ones are then changed inside the new text of the outer one. */
function applyTextChanges(text: string, offset: number, changes: readonly TextChange[]): string {
  const sorted = [...changes].sort((a, b) => a.start - b.start || b.end - a.end);
  let result = '';
  let position = 0;
  let index = 0;
  while (index < sorted.length) {
    const change = sorted[index];
    if (!change) {
      break;
    }
    const inner: TextChange[] = [];
    for (index++; (sorted[index]?.start ?? Infinity) < change.end; index++) {
      const other = sorted[index];
      const start = (other?.start ?? 0) - change.start;
      // Only where the new text still has the inner link in the same place.
      if (other && change.newText.startsWith(other.original, start)) {
        inner.push(other);
      }
    }
    result += text.slice(position, change.start - offset) + applyTextChanges(change.newText, change.start, inner);
    position = change.end - offset;
  }
  return result + text.slice(position);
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

/** Obsidian may have written the new name already, and a `#` in the path hides the rest of it. */
function isSameLink(link: LinkText, { found, name, target }: ExpectedLink): boolean {
  const names = [name, getLinkName(target.path), ...found ? [getLinkName(found.path)] : []];
  return names.includes(getLinkName(link.path)) || names.includes(getLinkName(decodePath(link.path + link.subpath)));
}

interface ExpectedLink {
  /** The file that Obsidian takes the link for, when it is not the target. Obsidian updates the link when that file moves. */
  readonly found: null | TFile;
  readonly hadPercent: boolean;
  /** Whether the path is the shortest relative one. Then it must be so after the move too, not merely lead to the file. */
  readonly isExact: boolean;
  /** The name in the link, to notice when the user swaps links meanwhile. */
  readonly name: string;
  readonly style: PathStyle;
  readonly subpath: string;
  readonly target: TFile;
}

/**
 * A note that Obsidian garbles when it updates the links: one with a link inside a link, `[![](small.png)](big.png)`, or
 * with a link to a path with `%`, which Obsidian does not encode.
 */
export interface FragileNote {
  readonly content: string;
  readonly expected: readonly (ExpectedLink | null)[];
  /** The new path has a `%`, so every link to the moved files is at risk. */
  readonly isEveryLinkFragile: boolean;
  readonly refs: readonly Ref[];
  /** What Obsidian made of the note when it updated the links. */
  readonly writes: LinkWrite[];
}

interface LinkWrite {
  readonly from: string;
  readonly to: string;
}

const watchedNotes = new WeakMap<TFile, FragileNote>();

/** Call when Obsidian updates the links of a note, so that what it garbles can be told from what the user types. */
export function recordLinkWrite(note: TFile, from: string, to: string): void {
  watchedNotes.get(note)?.writes.push({ from, to });
}

/** Where the links of notes led before the first file of a move. Later they may seem to lead to a namesake. */
export type CoveredLinks = Map<TFile, (null | TFile)[]>;

interface SnapshotOptions {
  /** What other snapshots of the same move have found. This one adds its links. */
  readonly covered?: CoveredLinks;
  /** Where the files will go, when it is known. */
  readonly newPaths?: readonly string[];
  /** Also finds the links that Obsidian itself cannot follow, such as those to a file with `#` in its name. */
  readonly isThorough?: boolean;
  /** The notes of this kind that other snapshots of the same move have remembered. Only the first one saw the note before any file moved. */
  readonly fragileNotes?: Map<TFile, FragileNote>;
}

/** Set when display text that repeats the old name of the target must follow the new name. */
interface RenamedNote {
  readonly oldName: string;
  readonly target: TFile;
}

/** Remembers where links lead before files move, and repairs the links that lead elsewhere afterwards. */
export class LinkSnapshot {
  private readonly app: App;
  private readonly fragileNotes = new Map<TFile, FragileNote>();
  private readonly notes = new Map<TFile, (ExpectedLink | null)[]>();

  private constructor(app: App) {
    this.app = app;
  }

  /** Covers the links to the given files and the links inside them. */
  public static async create(app: App, files: Iterable<TFile>, options: SnapshotOptions = {}): Promise<LinkSnapshot> {
    const { covered = new Map<TFile, (null | TFile)[]>(), fragileNotes = new Map<TFile, FragileNote>(), isThorough = false, newPaths = [] } = options;
    const isEveryLinkFragile = newPaths.some((path) => path.includes('%'));
    const result = new LinkSnapshot(app);
    const paths = new Set([...files].map((file) => file.path));
    // Also the new names, because a file may become a namesake of the one that a link leads to.
    const names = new Set([...paths, ...newPaths].map(getLinkName));
    /** What the links of the note mean now. `null` when the note has nothing to do with the files. */
    const describe = (source: TFile): null | { expected: (ExpectedLink | null)[]; isFragile: boolean; isIndexed: boolean; refs: readonly Ref[] } => {
      const cache = app.metadataCache.getFileCache(source);
      const isMoving = paths.has(source.path);
      const targets = Object.keys(app.metadataCache.resolvedLinks[source.path] ?? {});
      // The names are compared too, because Obsidian may take a Markdown link for one to another file, or not follow it.
      const isNamed = (): boolean => [...getLinkNames(cache)].some((name) => names.has(name));
      if (!isThorough && !isMoving && !targets.some((target) => paths.has(target)) && !isNamed()) {
        return null;
      }
      const refs = getRefs(cache);
      const known = covered.get(source);
      const targetFiles = refs.map((ref) => resolveRef(app, ref, source.path));
      const isFragile = isEveryLinkFragile || targetFiles.some((target) => target?.path.includes('%')) || refs.some((ref, index) => isInside(refs[index + 1], ref));
      const expected = refs.map((ref, index) => {
        const link = parseLinkText(ref.original);
        const target = targetFiles[index];
        const coveredTarget = known?.length === refs.length ? known[index] : null;
        if (!link || !target || (coveredTarget && coveredTarget !== target)) {
          return null;
        }
        const found = app.metadataCache.getFirstLinkpathDest(link.path, source.path);
        if (!isMoving && !isFragile && !paths.has(target.path) && !(found && paths.has(found.path)) && !names.has(getLinkName(link.path))) {
          return null;
        }
        const style = getPathStyle(app, link, source.path, target);
        const isExact = style === 'relative' && link.path === getLinkPath(app, { isWiki: link.isWiki, sourcePath: source.path, style, target });
        return { found: found === target ? null : found, hadPercent: target.path.includes('%'), isExact, name: getLinkName(link.path), style, subpath: link.subpath, target };
      });
      return { expected, isFragile, isIndexed: cache !== null, refs };
    };

    const unsure: TFile[] = [];
    for (const source of app.vault.getMarkdownFiles()) {
      const note = describe(source);
      if (note) {
        result.notes.set(source, note.expected);
        if (!note.isIndexed || (note.isFragile && !fragileNotes.has(source))) {
          unsure.push(source);
        }
      }
    }
    // A note that was written a moment ago has no index, or an old one.
    const deadline = Date.now() + CACHE_RETRY_COUNT * CACHE_RETRY_DELAY;
    for (const source of unsure) {
      for (;;) {
        let content: string;
        try {
          content = await app.vault.read(source);
        } catch (error) {
          // The user can still rename other files.
          console.warn(`Consistent Attachments and Links: ${source.path} cannot be read.`, error);
          break;
        }
        const note = describe(source);
        if (note?.isIndexed && note.refs.every(({ original, range }) => !range || content.slice(range.start, range.end) === original)) {
          const { expected, isFragile, refs } = note;
          result.notes.set(source, expected);
          if (isFragile && !fragileNotes.has(source)) {
            const fragileNote: FragileNote = { content, expected, isEveryLinkFragile, refs, writes: [] };
            watchedNotes.set(source, fragileNote);
            fragileNotes.set(source, fragileNote);
            result.fragileNotes.set(source, fragileNote);
          }
          break;
        }
        if (Date.now() > deadline) {
          break;
        }
        await sleep(CACHE_RETRY_DELAY);
      }
    }
    for (const [source, expected] of result.notes) {
      const known = covered.get(source);
      if (!known) {
        covered.set(source, expected.map((wanted) => wanted?.target ?? null));
      } else if (known.length === expected.length) {
        for (const [index, wanted] of expected.entries()) {
          known[index] ??= wanted?.target ?? null;
        }
      }
    }
    return result;
  }

  public async repair(renamed?: RenamedNote): Promise<void> {
    const errors: unknown[] = [];
    // A note that cannot be written must not keep the others from being repaired.
    const attempt = async (action: () => Promise<unknown>): Promise<void> => {
      try {
        await action();
      } catch (error) {
        errors.push(error);
      }
    };
    for (const [source, note] of this.fragileNotes) {
      await attempt(() => this.repairFragile(source, note, renamed));
    }
    for (const [source, expected] of this.notes) {
      if (expected.every((wanted) => wanted === null)) {
        continue;
      }
      await attempt(() => editRefs(this.app, source, (ref, index, refs) => {
        const wanted = expected[index];
        // A different number of links means that the note was edited meanwhile, so the positions no longer pair up.
        return wanted && refs.length === expected.length ? this.getNewText(source, ref, wanted, renamed) : null;
      }));
    }
    if (errors.length > 0) {
      throw errors[0];
    }
  }

  private getNewText(source: TFile, ref: Ref, wanted: ExpectedLink, renamed?: RenamedNote): null | string {
    const link = parseLinkText(ref.original);
    if (!link || !wanted.target.parent || !isSameLink(link, wanted)) {
      return null;
    }
    const text = renamed?.target === wanted.target && link.text === renamed.oldName ? renamed.target.basename : link.text;
    // A relative path that Obsidian takes for one from the root of the vault is right only when it was so before.
    const isFound = wanted.found !== null || link.path.includes('#') || this.app.metadataCache.getFirstLinkpathDest(link.path, source.path) === wanted.target;
    const isValid = wanted.style === 'relative' || wanted.style === 'root'
      ? isFound && getExactTarget(this.app, link.path, source.path) === wanted.target
      : resolvePath(this.app, link.path, source.path, link.isWiki) === wanted.target;
    const { subpath } = wanted;
    const isKept = isValid && (!wanted.isExact || link.path.includes('#'));
    const path = isKept ? link.path : getLinkPath(this.app, { isWiki: link.isWiki, sourcePath: source.path, style: wanted.style, target: wanted.target });
    return path === link.path && subpath === link.subpath && text === link.text ? null : formatLinkText({ ...link, path, subpath, text });
  }

  /**
   * Obsidian replaces a link and the one inside it by their old positions, which mixes them up. And `%%`, which comes from
   * `50% off.png`, starts a comment. So the lines with such links are written again from the text that the note had before.
   */
  private async repairFragile(source: TFile, { content, expected, isEveryLinkFragile, refs, writes }: FragileNote, renamed?: RenamedNote): Promise<void> {
    // A link to a file that was deleted meanwhile leads to its twin now, which the old text does not know.
    if (this.app.vault.getFileByPath(source.path) !== source || expected.some((wanted) => wanted && !wanted.target.parent)) {
      return;
    }
    const oldLines = content.split('\n');
    const fragileLines = new Map<number, { isSame: (line: string) => boolean; newLine: string }>();
    let start = 0;
    for (const [index, line] of oldLines.entries()) {
      const end = start + line.length;
      const inLine = refs.flatMap((ref, refIndex) => ref.range && ref.range.start >= start && ref.range.end <= end ? [{ ref, wanted: expected[refIndex] }] : []);
      if (inLine.some(({ ref, wanted }, position) => (wanted && (isEveryLinkFragile || wanted.target.path.includes('%') || wanted.hadPercent)) || isInside(inLine[position + 1]?.ref, ref))) {
        const changes = inLine.flatMap(({ ref, wanted }) => {
          const newText = wanted ? this.getNewText(source, ref, wanted, renamed) : null;
          return newText !== null && ref.range ? [{ ...ref.range, newText, original: ref.original }] : [];
        });
        const newLine = applyTextChanges(line, start, changes);
        const paths = inLine.flatMap(({ wanted }) => wanted ? [wanted.target.path, encodePath(wanted.target.path)] : []);
        // The line as it was, and as Obsidian wrote it from that. Any other text is an edit of the user.
        const known = new Set([line]);
        for (const { from, to } of writes) {
          const written = to.split('\n')[index];
          if (written !== undefined && known.has(from.split('\n')[index] ?? '')) {
            known.add(written);
          }
        }
        // A future version of Obsidian may write in another way.
        const isSame = (current: string): boolean => writes.length > 0 ? known.has(current) : hasOnlyKnownWords(current, [line, newLine, ...paths]);
        fragileLines.set(index, { isSame, newLine });
      }
      start = end + 1;
    }
    const lineNumbers = new Set(refs.map((ref) => ref.line - 1));
    const update = (current: string): string => {
      const lines = current.split('\n');
      // Obsidian changes only the lines with links. Anything else is an edit of the user, and then the note is left alone.
      const isEdited = lines.length !== oldLines.length || oldLines.some((line, index) => !lineNumbers.has(index) && !isFrontmatterLine(index) && line !== lines[index]);
      return isEdited ? current : lines.map((line, index) => {
        const fragileLine = fragileLines.get(index);
        return fragileLine?.isSame(line) ? fragileLine.newLine : line;
      }).join('\n');
    };
    const frontmatterEnd = oldLines[0]?.trimEnd() === '---' ? oldLines.findIndex((line, index) => index > 0 && line.trimEnd() === '---') : -1;
    const isFrontmatterLine = (index: number): boolean => index <= frontmatterEnd;
    const current = await this.app.vault.read(source);
    if (update(current) !== current) {
      await this.app.vault.process(source, update);
    }
    // The next step may move more files, and must see these links rather than the garbled ones.
    for (let attempt = 0; attempt < CACHE_RETRY_COUNT; attempt++) {
      const known = getRefs(this.app.metadataCache.getFileCache(source));
      const written = await this.app.vault.read(source);
      if (known.length === refs.length && known.every(({ original, range }) => !range || written.slice(range.start, range.end) === original)) {
        return;
      }
      await sleep(CACHE_RETRY_DELAY);
    }
  }
}

/** Whether every word of the line comes from the known texts. A word that does not was typed by the user meanwhile, and must not get lost. */
function hasOnlyKnownWords(line: string, knownTexts: readonly string[]): boolean {
  const known = knownTexts.join('\n');
  // Obsidian cuts words where it replaces a link by an old position, so a part of a word is known too.
  return (line.match(/[\p{L}\p{N}]+/gu) ?? []).every((word) => known.includes(word));
}

function isInside(inner: Ref | undefined, outer: Ref): boolean {
  return Boolean(inner?.range && outer.range && inner.range.start >= outer.range.start && inner.range.end <= outer.range.end);
}
