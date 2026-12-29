import type { TFile } from 'obsidian';

import type { Context } from './context.ts';

import { formatLinkText, parseLinkText } from './link-text.ts';
import { editRefs, getLinkName, getLinkNames, getLinkPath, getPathStyle, getRefs, LinkSnapshot, type Ref, resolveRef } from './links.ts';
import { basename, dirname, isInFolder, join, splitExtension } from './paths.ts';
import { findMentionedPaths, getMentionText } from './text-mentions.ts';

const READ_BATCH_SIZE = 50;
const CUSTOM_LOCATION_PLUGIN_ID = 'obsidian-custom-attachment-location';

export interface CanvasContent {
  /** `null` when the canvas is damaged and cannot be parsed. */
  readonly nodes: null | readonly CanvasNode[];
  readonly text: string;
}

interface CanvasNode {
  /** The image behind a group. */
  readonly background?: unknown;
  readonly file?: unknown;
  readonly text?: unknown;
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
  return (isRelative ? join(dirname(notePath), location) : join(location)) ?? '';
}

/** The files a note links to that are attachments, in the order of the links. */
export async function getLinkedAttachments(context: Context, note: TFile): Promise<TFile[]> {
  const { app, settings } = context;
  const targets = note.extension === 'canvas'
    ? await getCanvasTargets(context, note)
    : getRefs(app.metadataCache.getFileCache(note)).map((ref) => resolveRef(app, ref, note.path));
  return [...new Set(targets)].filter((file): file is TFile => file !== null && !settings.isNote(file.path));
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
    if (!result.has(note.path) && resolveRef(context.app, ref, note.path) === target) {
      result.add(note.path);
    }
  }
  const [shortName] = getWrittenNames(target);
  for (const canvas of vault.getFiles().filter((file) => file.extension === 'canvas' && !result.has(file.path))) {
    const { nodes, text } = await readCanvas(context, canvas);
    // A damaged canvas cannot be parsed, but its text can still be searched.
    if (nodes ? nodes.some((node) => node.file === target.path || node.background === target.path || (typeof node.text === 'string' && node.text.includes(shortName))) : text.includes(shortName)) {
      result.add(canvas.path);
    }
  }
  for (const path of await getMentioningPaths(context, target)) {
    result.add(path);
  }
  result.delete(getReportPath(context.settings.data.consistencyReportFile));
  return [...result];
}

/**
 * The notes and bases that name a file in HTML, such as `<img src="…">`, in a base, in a code block, or in a property
 * without a link, such as `cover: image.png`. Neither Obsidian nor this plugin updates such a path, so the file must stay where it is.
 */
export async function getMentioningPaths(context: Context, target: TFile): Promise<string[]> {
  const { vault } = context.app;
  const reportPath = getReportPath(context.settings.data.consistencyReportFile);
  const files = vault.getFiles().filter((file) => (file.extension === 'md' || file.extension === 'base') && file.path !== reportPath);
  const changed = files.filter((file) => {
    const known = context.mentionTexts.get(file);
    return known?.mtime !== file.stat.mtime || known.size !== file.stat.size;
  });
  for (let index = 0; index < changed.length; index += READ_BATCH_SIZE) {
    await Promise.all(changed.slice(index, index + READ_BATCH_SIZE).map(async (file) => {
      const { mtime, size } = file.stat;
      context.mentionTexts.set(file, { mtime, size, text: getMentionText(await vault.cachedRead(file), file.extension === 'base') });
    }));
  }

  const names = getWrittenNames(target).map((name) => name.normalize('NFC'));
  return files.filter((file) => {
    const text = context.mentionTexts.get(file)?.text ?? '';
    return text !== '' && names.flatMap((name) => findMentionedPaths(text, name)).some((path) => {
      // Another file with the same name does not count when the path leads exactly to it.
      const exact = [join(dirname(file.path), path), join(path)].map((candidate) => vault.getFileByPath(candidate ?? '') ?? vault.getFileByPath(`${candidate ?? ''}.md`)).filter((found) => found !== null);
      return exact.length === 0 || exact.includes(target);
    });
  }).map((file) => file.path);
}

/** The links in notes that end with the name of the file, wherever they lead. */
function getRefsByName(context: Context, target: TFile): { note: TFile; ref: Ref }[] {
  const { metadataCache, vault } = context.app;
  const name = getLinkName(target.name);
  const reportPath = getReportPath(context.settings.data.consistencyReportFile);
  return vault.getMarkdownFiles().filter((note) => note.path !== reportPath).flatMap((note) => {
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
  return app.vault.getFileByPath(attachment.path) === attachment && !settings.isIgnored(attachment.path) && !settings.isShared(attachment.path)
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

/** The note with the consistency report. It links to files only to name them, so it does not count as a user of them. */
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
  const snapshot = new LinkSnapshot(context.app, files);
  try {
    for (const { file, newPath } of moves) {
      const freePath = getFreePath(context, newPath);
      await ensureFolder(context, dirname(freePath));
      await context.move(file, freePath);
    }
  } finally {
    await snapshot.repair();
  }
}

/** Makes one note use another file in place of the one it links to. */
export async function retarget(context: Context, note: TFile, from: TFile, to: TFile): Promise<void> {
  const { app } = context;
  if (note.extension === 'canvas') {
    await app.vault.process(note, (content) => content.replaceAll(JSON.stringify(from.path), () => JSON.stringify(to.path)));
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

async function readCanvas(context: Context, canvas: TFile): Promise<CanvasContent> {
  const { mtime, size } = canvas.stat;
  const known = context.canvases.get(canvas);
  if (known?.mtime === mtime && known.size === size) {
    return known.content;
  }
  const text = await context.app.vault.cachedRead(canvas);
  let nodes: null | readonly CanvasNode[] = null;
  try {
    nodes = text.trim() === '' ? [] : (JSON.parse(text) as { nodes?: CanvasNode[] }).nodes ?? [];
  } catch {
    console.warn(`Consistent Attachments and Links: ${canvas.path} is damaged.`);
  }
  const content = { nodes, text: nodes ? '' : text };
  context.canvases.set(canvas, { content, mtime, size });
  return content;
}

async function getCanvasTargets(context: Context, canvas: TFile): Promise<(null | TFile)[]> {
  const { nodes } = await readCanvas(context, canvas);
  return (nodes ?? []).map((node) => typeof node.file === 'string' ? context.app.vault.getFileByPath(node.file) : null);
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
