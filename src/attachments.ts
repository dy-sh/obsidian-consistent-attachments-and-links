import type { CachedMetadata, TFile, TFolder } from 'obsidian';

import type { Context } from './context.ts';

import { formatLinkText, parseLinkText } from './link-text.ts';
import { editRefs, getLinkName, getLinkNames, getLinkPath, getPathStyle, getRefs, isExactPath, LinkSnapshot, type Ref, resolveRef } from './links.ts';
import { basename, dirname, isInFolder, join, splitExtension } from './paths.ts';
import { decodePlainPath, findPlainPaths, replacePlainPaths } from './plain-paths.ts';
import { findMentionedPaths, getMentionText, getSearchText } from './text-mentions.ts';

const READ_BATCH_SIZE = 50;
/** The first heading of every report, also of those from older versions. */
export const REPORT_START = 'Bad links';
const CUSTOM_LOCATION_PLUGIN_ID = 'obsidian-custom-attachment-location';

export interface CanvasContent {
  /** The files on cards, and the images behind groups. */
  readonly files: ReadonlySet<string>;
  /** The text of the cards in lower case, or the whole canvas when it is damaged and cannot be parsed. `null` when it cannot be read. */
  readonly text: null | string;
}

interface CanvasNode {
  /** The image behind a group. */
  readonly background?: unknown;
  readonly file?: unknown;
  readonly text?: unknown;
}

/** An attachment, or the folder that counts as one attachment with everything in it. */
export interface AttachmentItem {
  readonly files: readonly TFile[];
  readonly item: TFile | TFolder;
}

/** What Obsidian knows about a note, and the parts of the note that Obsidian does not know. */
export interface NoteMentions {
  readonly cache: CachedMetadata | null;
  readonly mtime: number;
  /** The names at the end of the paths that `PlainPathSnapshot` can update. */
  readonly plainNames: ReadonlySet<string>;
  readonly size: number;
  /** `null` when the file cannot be read. Then it may use anything. */
  readonly text: null | string;
}

/** The folder the attachments of a note belong in, by Obsidian's `Default location for new attachments`. */
export async function getAttachmentFolder(context: Context, notePath: string, attachmentName: string): Promise<string> {
  const { app } = context;
  if (app.plugins.enabledPlugins.has(CUSTOM_LOCATION_PLUGIN_ID)) {
    return await getCustomAttachmentFolder(context, notePath, attachmentName);
  }
  const configured = app.vault.getConfig('attachmentFolderPath');
  const location = typeof configured === 'string' ? configured : '/';
  const isRelative = location === '.' || location.startsWith('./');
  return getRealFolderPath(context, (isRelative ? join(dirname(notePath), location) : join(location)) ?? '');
}

/** The path of the folder as it is on disk. Obsidian ignores letter case when it looks for the attachment folder, and so do most disks. */
function getRealFolderPath(context: Context, path: string): string {
  const { vault } = context.app;
  if (path === '' || vault.getFolderByPath(path)) {
    return path;
  }
  const found = vault.getAbstractFileByPathInsensitive?.(path);
  if (found && vault.getFolderByPath(found.path)) {
    return found.path;
  }
  const parent = getRealFolderPath(context, dirname(path));
  return `${parent === '' ? '' : `${parent}/`}${basename(path)}`;
}

/** The files a note links to that are attachments, in the order of the links. A base is written by the user, like a note. */
export async function getLinkedAttachments(context: Context, note: TFile): Promise<TFile[]> {
  const { app, settings } = context;
  const targets = note.extension === 'canvas'
    ? await getCanvasTargets(context, note)
    : getRefs(app.metadataCache.getFileCache(note)).map((ref) => resolveRef(app, ref, note.path));
  return [...new Set(targets)].filter((file): file is TFile => file !== null && !settings.isNote(file.path) && file.extension !== 'base');
}

/**
 * The notes, canvases and bases that use a file, also in HTML, in code blocks and in the text of properties. Canvases are read directly, because older versions of Obsidian do not index
 * them, and neither does any version while its Canvas plugin is off. A canvas that only mentions the name counts too:
 * it is better to keep a file that nobody needs than to delete one that somebody does.
 */
export async function getSourcePaths(context: Context, target: TFile): Promise<string[]> {
  const { metadataCache: { resolvedLinks }, vault } = context.app;
  const result = new Set(Object.keys(resolvedLinks).filter((sourcePath) => resolvedLinks[sourcePath]?.[target.path]));
  // Obsidian may take a Markdown link for one to a file with the same name elsewhere, or not follow it because of a `#`.
  for (const { note, ref } of getRefsByName(context, target)) {
    if (!result.has(note.path) && (resolveRef(context.app, ref, note.path) === target || isExactPath(context.app, parseLinkText(ref.original)?.path ?? ref.link, note.path, target))) {
      result.add(note.path);
    }
  }
  const searchedName = getWrittenNames(target)[0].normalize('NFC').toLowerCase();
  for (const canvas of vault.getFiles().filter((file) => file.extension === 'canvas' && !result.has(file.path))) {
    const { files, text } = await readCanvas(context, canvas);
    if (text === null || files.has(target.path) || text.includes(searchedName)) {
      result.add(canvas.path);
    }
  }
  for (const path of await getMentioningPaths(context, target)) {
    result.add(path);
  }
  return [...result].filter((path) => !isReport(context, path));
}

/**
 * The notes and bases that name a file in HTML, such as `<img src="…">`, in a base, in a code block, or in a property
 * without a link, such as `cover: image.png`. Neither Obsidian nor this plugin updates such a path, so the file must stay where it is.
 */
export async function getMentioningPaths(context: Context, target: TFile): Promise<string[]> {
  const { vault } = context.app;
  const mentions = await readMentions(context);
  const names = getWrittenNames(target).map((name) => name.normalize('NFC'));
  return [...mentions].filter(([file, { text }]) => text === null || isMentioned(vault, names, target, file.path, text)).map(([file]) => file.path);
}

/** Whether the note names the file in a way that nothing updates, so that the file cannot move along with the note. */
export async function hasFixedMention(context: Context, note: TFile, targets: readonly TFile[]): Promise<boolean> {
  const { vault } = context.app;
  if (note.extension !== 'md') {
    return false;
  }
  const content = await vault.cachedRead(note);
  const paths = findPlainPaths(content, false);
  const rest = getMentionText(replacePlainPaths(content, paths, paths.map(() => '')), false);
  // A path from the folder of the note stays right when both move.
  return targets.some((target) => getWrittenNames(target).flatMap((name) => findMentionedPaths(rest, name.normalize('NFC')))
    .some((path) => path.includes('/') && join(path) === target.path && join(dirname(note.path), path) !== target.path));
}

function isMentioned(vault: Context['app']['vault'], names: readonly string[], target: TFile, sourcePath: string, text: string): boolean {
  return text !== '' && names.flatMap((name) => findMentionedPaths(text, name)).some((path) => {
    // Another file with the same name does not count when the path leads exactly to it.
    const exact = [join(dirname(sourcePath), path), join(path)].map((candidate) => vault.getFileByPath(candidate ?? '') ?? vault.getFileByPath(`${candidate ?? ''}.md`)).filter((found) => found !== null);
    return exact.length === 0 || exact.includes(target);
  });
}

/** Reads the notes and bases that changed since the last time. The first time takes a moment in a big vault. */
export async function readMentions(context: Context): Promise<Map<TFile, NoteMentions>> {
  const { metadataCache, vault } = context.app;
  const files = vault.getFiles().filter((file) => (file.extension === 'md' || file.extension === 'base') && !isReport(context, file.path));
  const changed = files.filter((file) => {
    const known = context.mentions.get(file);
    return known?.mtime !== file.stat.mtime || known.size !== file.stat.size || known.cache !== metadataCache.getFileCache(file);
  });
  for (let index = 0; index < changed.length; index += READ_BATCH_SIZE) {
    await Promise.all(changed.slice(index, index + READ_BATCH_SIZE).map(async (file) => {
      const { mtime, size } = file.stat;
      const isBase = file.extension === 'base';
      const cache = metadataCache.getFileCache(file);
      const content = await readOrNull(context, file);
      if (content === null) {
        // Not the time and size of the file, so that it is read again the next time.
        context.mentions.set(file, { cache, mtime: -1, plainNames: new Set(), size: -1, text: null });
        return;
      }
      context.mentions.set(file, {
        cache,
        mtime,
        plainNames: new Set(findPlainPaths(content, isBase).map((path) => basename(decodePlainPath(path)).toLowerCase())),
        size,
        text: getMentionText(content, isBase, new Set((cache?.frontmatterLinks ?? []).map(({ original }) => original)))
      });
    }));
  }
  return new Map(files.flatMap((file): [TFile, NoteMentions][] => {
    const known = context.mentions.get(file);
    return known ? [[file, known]] : [];
  }));
}

/** The links in notes that end with the name of the file, wherever they lead. */
function getRefsByName(context: Context, target: TFile): { note: TFile; ref: Ref }[] {
  const { metadataCache, vault } = context.app;
  const name = getLinkName(target.name);
  return vault.getMarkdownFiles().filter((note) => !isReport(context, note.path)).flatMap((note) => {
    const cache = metadataCache.getFileCache(note);
    return getLinkNames(cache).has(name)
      ? getRefs(cache).filter((ref) => getLinkName(parseLinkText(ref.original)?.path ?? ref.link) === name).map((ref) => ({ note, ref }))
      : [];
  });
}

/** How text may name the file. `![[drawing.excalidraw]]` means `drawing.excalidraw.md`. The shortest name comes first. */
function getWrittenNames(file: TFile): [string, ...string[]] {
  return file.extension === 'md' ? [file.basename, file.name] : [file.name];
}

/** Whether the attachment can be deleted, because nothing needs it. `deletedPath` is a note that is gone, but may still be in the index. */
export async function isUnused(context: Context, attachment: TFile, deletedPath?: string): Promise<boolean> {
  const { app, settings } = context;
  // A note moved outside Obsidian looks deleted, and its links are broken until the user repairs them.
  const isMentionedInBrokenLinks = (): boolean => Object.values(app.metadataCache.unresolvedLinks)
    .some((links) => Object.keys(links).some((link) => getLinkName(link.replace(/#.*$/s, '')) === getLinkName(attachment.name)))
    || getRefsByName(context, attachment).some(({ note, ref }) => resolveRef(app, ref, note.path) === null);
  // Taken out of its folder, a part of a saved web page would leave the page broken.
  return app.vault.getFileByPath(attachment.path) === attachment && getUnitFolderPath(context, attachment.path) === null && !settings.isIgnored(attachment.path) && !settings.isShared(attachment.path)
    && !isMentionedInBrokenLinks() && (await getSourcePaths(context, attachment)).every((source) => source === deletedPath);
}

/** The outermost folder around the attachment that the user marked as a single unit. */
export function getUnitFolderPath(context: Context, attachmentPath: string): null | string {
  const segments = dirname(attachmentPath).split('/');
  for (let length = 1; length <= segments.length; length++) {
    const path = segments.slice(0, length).join('/');
    if (path !== '' && basename(path) !== '' && context.settings.isAttachmentUnitFolder(path)) {
      return path;
    }
  }
  return null;
}

export function getItem(context: Context, attachment: TFile): AttachmentItem {
  const { vault } = context.app;
  const unitPath = getUnitFolderPath(context, attachment.path);
  const folder = unitPath === null ? null : vault.getFolderByPath(unitPath);
  return folder ? { files: vault.getFiles().filter((file) => isInFolder(file.path, folder.path)), item: folder } : { files: [attachment], item: attachment };
}

/** The notes, canvases and bases that use any file of the item. */
export async function getItemSourcePaths(context: Context, { files }: AttachmentItem): Promise<string[]> {
  const result = new Set<string>();
  for (const file of files) {
    for (const path of await getSourcePaths(context, file)) {
      result.add(path);
    }
  }
  return [...result];
}

/** Whether the note is the consistency report. It links to files only to name them, so it does not count as a user of them. */
export function isReport(context: Context, path: string): boolean {
  const { metadataCache, vault } = context.app;
  // The user may have chosen the path of a real note by mistake.
  const file = path === getReportPath(context.settings.data.consistencyReportFile) ? vault.getFileByPath(path) : null;
  return file !== null && (metadataCache.getFileCache(file)?.headings?.[0]?.heading.startsWith(REPORT_START) ?? false);
}

/** The path of the note with the consistency report. */
export function getReportPath(setting: string): string {
  const path = join(setting.trim()) ?? '';
  if (path === '') {
    return 'consistency-report.md';
  }
  return path.toLowerCase().endsWith('.md') ? path : `${path}.md`;
}

/** Returns the path itself when it is free, or the path with ` 1`, ` 2`, … added to the name. */
export function getFreePath(context: Context, path: string): string {
  const { extension, stem } = splitExtension(basename(path), context.settings.data.treatAsAttachmentExtensions);
  const folder = dirname(path);
  let candidate = path;
  for (let index = 1; context.app.vault.getAbstractFileByPathInsensitive?.(candidate) ?? context.app.vault.getAbstractFileByPath(candidate); index++) {
    candidate = `${folder === '' ? '' : `${folder}/`}${stem} ${String(index)}${extension}`;
  }
  return candidate;
}

export async function ensureFolder(context: Context, path: string): Promise<void> {
  if (path !== '' && !context.app.vault.getFolderByPath(path)) {
    await context.app.vault.createFolder(path);
  }
}

export async function hasSameContent(context: Context, a: TFile, b: TFile): Promise<boolean> {
  if (a.stat.size !== b.stat.size) {
    return false;
  }
  const [left, right] = await Promise.all([context.app.vault.readBinary(a), context.app.vault.readBinary(b)]);
  const leftBytes = new Uint8Array(left);
  const rightBytes = new Uint8Array(right);
  return leftBytes.length === rightBytes.length && leftBytes.every((byte, index) => byte === rightBytes[index]);
}

/** Moves files and folders, then repairs the links that Obsidian did not keep exact. */
export async function moveAll(context: Context, moves: readonly { readonly file: Parameters<Context['move']>[0]; readonly newPath: string }[]): Promise<void> {
  if (moves.length === 0) {
    return;
  }
  const { vault } = context.app;
  const files = vault.getFiles().filter((file) => moves.some((move) => file === move.file || isInFolder(file.path, move.file.path)));
  const snapshot = await LinkSnapshot.create(context.app, files, { newPaths: moves.flatMap(({ newPath }) => [newPath, getFreePath(context, newPath)]) });
  const oldPaths = new Map(files.map((file) => [file, file.path]));
  const errors: unknown[] = [];
  for (const { file, newPath } of moves) {
    // One file that cannot be moved must not keep the others from moving.
    try {
      const folder = getRealFolderPath(context, dirname(newPath));
      const freePath = getFreePath(context, `${folder === '' ? '' : `${folder}/`}${basename(newPath)}`);
      await ensureFolder(context, folder);
      await context.move(file, freePath);
    } catch (error) {
      errors.push(error);
    }
  }
  await snapshot.repair();
  await updateCanvases(context, oldPaths);
  if (errors.length > 0) {
    throw errors[0];
  }
}

/** Obsidian updates canvases only while its Canvas plugin is on. */
async function updateCanvases(context: Context, oldPaths: ReadonlyMap<TFile, string>): Promise<void> {
  const { app } = context;
  if (app.internalPlugins?.getEnabledPluginById('canvas')) {
    return;
  }
  for (const canvas of app.vault.getFiles().filter((file) => file.extension === 'canvas')) {
    const { files } = await readCanvas(context, canvas);
    const moved = [...oldPaths].filter(([file, oldPath]) => file.path !== oldPath && files.has(oldPath));
    if (moved.length > 0) {
      await app.vault.process(canvas, (content) => replaceInCanvas(content, new Map(moved.map(([file, oldPath]) => [oldPath, file.path]))));
    }
  }
}

/** In one pass, so that a file that took the path of another one is not replaced twice. */
function replaceInCanvas(content: string, newPaths: ReadonlyMap<string, string>): string {
  const texts = new Map([...newPaths].map(([from, to]) => [JSON.stringify(from), JSON.stringify(to)]));
  return content.replace(/"(?:[^"\\]|\\.)*"/g, (text) => texts.get(text) ?? text);
}

/** Whether `retarget` can make the note use another file. It cannot change the text of a card in a canvas. */
export async function canRetarget(context: Context, note: TFile, from: TFile): Promise<boolean> {
  return note.extension === 'canvas' ? (await readCanvas(context, note)).files.has(from.path) : note.extension === 'md';
}

/** Makes one note use another file in place of the one it links to. */
export async function retarget(context: Context, note: TFile, from: TFile, to: TFile): Promise<void> {
  const { app } = context;
  if (note.extension === 'canvas') {
    await app.vault.process(note, (content) => replaceInCanvas(content, new Map([[from.path, to.path]])));
    return;
  }
  await editRefs(app, note, (ref) => {
    const link = parseLinkText(ref.original);
    if (!link || resolveRef(app, ref, note.path) !== from) {
      return null;
    }
    const style = getPathStyle(app, link, note.path, from);
    const path = getLinkPath(app, { isWiki: link.isWiki, sourcePath: note.path, style, target: to });
    return formatLinkText({ ...link, path });
  });
}

/** A file may be locked, or be in a cloud while the computer is offline. That must not stop the user from renaming other files. */
async function readOrNull(context: Context, file: TFile): Promise<null | string> {
  try {
    return await context.app.vault.cachedRead(file);
  } catch (error) {
    console.warn(`Consistent Attachments and Links: ${file.path} cannot be read, so it may use any attachment.`, error);
    return null;
  }
}

async function readCanvas(context: Context, canvas: TFile): Promise<CanvasContent> {
  const { mtime, size } = canvas.stat;
  const known = context.canvases.get(canvas);
  if (known?.mtime === mtime && known.size === size) {
    return known.content;
  }
  const text = await readOrNull(context, canvas);
  if (text === null) {
    return { files: new Set(), text: null };
  }
  let content: CanvasContent;
  try {
    const nodes = text.trim() === '' ? [] : (JSON.parse(text) as { nodes?: CanvasNode[] }).nodes ?? [];
    const isText = (value: unknown): value is string => typeof value === 'string';
    content = {
      files: new Set(nodes.flatMap((node) => [node.file, node.background]).filter(isText)),
      text: getSearchText(nodes.map((node) => node.text).filter(isText).join('\n'))
    };
  } catch {
    // It can still be searched.
    console.warn(`Consistent Attachments and Links: ${canvas.path} is damaged.`);
    content = { files: new Set(), text: getSearchText(text) };
  }
  context.canvases.set(canvas, { content, mtime, size });
  return content;
}

async function getCanvasTargets(context: Context, canvas: TFile): Promise<(null | TFile)[]> {
  return [...(await readCanvas(context, canvas)).files].map((path) => context.app.vault.getFileByPath(path));
}

/** Obsidian creates the folder when it is asked for a path, so a folder that was not there is removed again. */
async function getCustomAttachmentFolder(context: Context, notePath: string, attachmentName: string): Promise<string> {
  const { app } = context;
  const before = new Set(app.vault.getAllFolders().map((folder) => folder.path));
  const folder = dirname(await app.fileManager.getAvailablePathForAttachment(attachmentName, notePath));
  for (let current = folder; current !== '' && !before.has(current); current = dirname(current)) {
    const created = app.vault.getFolderByPath(current);
    if (!created || created.children.length > 0) {
      break;
    }
    await app.vault.adapter.rmdir(current, true);
  }
  return folder;
}
