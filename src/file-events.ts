import type { CachedMetadata, TAbstractFile } from 'obsidian';

import { TFile } from 'obsidian';

import type { Context } from './context.ts';

import { getAttachmentFolder, getLinkedAttachments, getSourcePaths, hasSameContent, moveAll, retarget } from './attachments.ts';
import { waitUntilUnused } from './collect.ts';
import { cleanUpFolders } from './folders.ts';
import { getRefs, LinkSnapshot, resolveRef, sleep } from './links.ts';
import { dirname, isInFolder } from './paths.ts';

const RENAME_HANDLER_PLUGIN_ID = 'advanced-rename-and-delete-handler';
/** A note that comes back within this time was replaced, by a sync or a `git` checkout for example, and not deleted. */
const DELETION_CHECK_DELAY = 1500;

/** Two plugins that act on one move would move attachments twice, so this one stands down while the other is enabled. */
export function isHandledElsewhere(context: Context): boolean {
  return context.app.plugins.enabledPlugins.has(RENAME_HANDLER_PLUGIN_ID);
}

/**
 * Wraps Obsidian's rename, which every move and rename in the app goes through.
 * Returns a function that removes the wrapper.
 */
export function watchRenames(context: Context): () => void {
  const { fileManager, vault } = context.app;
  // Other plugins may wrap the same methods later. Then the wrapper stays in the chain, and only passes calls through.
  // eslint-disable-next-line @typescript-eslint/unbound-method -- Called with its object below.
  const originalRename = fileManager.renameFile;
  // eslint-disable-next-line @typescript-eslint/unbound-method -- Called with its object below.
  const originalGetConfig = vault.getConfig;
  let isActive = true;

  const renameFile: typeof originalRename = async function renameWithAttachments(file, newPath) {
    const rename = (): Promise<void> => originalRename.call(fileManager, file, newPath);
    if (!isActive) {
      await rename();
      return;
    }
    await context.enqueue(async () => {
      if (isHandledElsewhere(context) || context.settings.isIgnored(file.path)) {
        await rename();
      } else {
        await handleRename(context, file, rename);
      }
    });
  };
  const getConfig: typeof originalGetConfig = function getConfigWithSilentUpdate(key) {
    return key === 'alwaysUpdateLinks' && isActive && context.silentUpdateCount > 0 ? true : originalGetConfig.call(vault, key);
  };
  fileManager.renameFile = renameFile;
  vault.getConfig = getConfig;

  return () => {
    isActive = false;
    if (fileManager.renameFile === renameFile) {
      fileManager.renameFile = originalRename;
    }
    if (vault.getConfig === getConfig) {
      vault.getConfig = originalGetConfig;
    }
  };
}

/** Call when a note disappeared. `cache` is what Obsidian knew about the note. */
export async function handleDeletion(context: Context, note: TFile, cache: CachedMetadata | null): Promise<void> {
  const { app, settings } = context;
  const { path } = note;
  if (isHandledElsewhere(context) || settings.isIgnored(path) || !settings.isNote(path)) {
    return;
  }
  const attachments = settings.data.shouldDeleteAttachmentsWithNote
    ? [...new Set(getRefs(cache).map((ref) => resolveRef(app, ref, path)))].filter((file): file is TFile => file !== null && !settings.isNote(file.path))
    : [];
  await sleep(DELETION_CHECK_DELAY);
  await context.enqueue(async () => {
    if (await app.vault.adapter.exists(path)) {
      return;
    }
    const folders = [dirname(path)];
    for (const attachment of attachments) {
      const isPresent = app.vault.getFileByPath(attachment.path) === attachment;
      if (isPresent && !settings.isIgnored(attachment.path) && (await getSourcePaths(context, attachment)).every((source) => source === path)) {
        folders.push(dirname(attachment.path));
        await app.fileManager.trashFile(attachment);
      }
    }
    await cleanUpFolders(context, folders);
  });
}

async function handleRename(context: Context, file: TAbstractFile, rename: () => Promise<void>): Promise<void> {
  const { app, settings } = context;
  const { shouldChangeNoteBacklinksDisplayText, shouldMoveAttachmentsWithNote, shouldUpdateLinks } = settings.data;
  const oldPath = file.path;
  const oldFolder = dirname(oldPath);
  const isNote = file instanceof TFile && settings.isNote(oldPath);
  const oldName = file instanceof TFile ? file.basename : '';

  const movedFiles = file instanceof TFile ? [file] : app.vault.getFiles().filter((other) => isInFolder(other.path, oldPath));
  const snapshot = shouldUpdateLinks ? new LinkSnapshot(app, movedFiles) : null;
  const attachments = isNote && shouldMoveAttachmentsWithNote ? await getOwnAttachments(context, file) : [];

  if (shouldUpdateLinks) {
    await context.withSilentUpdate(rename);
  } else {
    await rename();
  }
  if (file.path === oldPath) {
    return;
  }

  await snapshot?.repair(isNote && shouldChangeNoteBacklinksDisplayText && file.basename !== oldName ? { oldName, target: file } : undefined);
  // Only the folders that attachments have left. A folder that the user emptied by moving a note is the user's to delete.
  await cleanUpFolders(context, await moveOwnAttachments(context, file, oldFolder, attachments));
}

interface OwnAttachment {
  readonly file: TFile;
  readonly oldPath: string;
  /** Where the file is inside the attachment folder or the folder of the note. */
  readonly relativePath: string;
  readonly root: 'attachments' | 'note';
}

/** The attachments that only this note uses and that live in its folder or in its attachment folder. */
async function getOwnAttachments(context: Context, note: TFile): Promise<OwnAttachment[]> {
  const { settings } = context;
  const noteFolder = dirname(note.path);
  const result: OwnAttachment[] = [];
  for (const file of await getLinkedAttachments(context, note)) {
    if (settings.isIgnored(file.path) || (await getSourcePaths(context, file)).some((source) => source !== note.path)) {
      continue;
    }
    const attachmentFolder = await getAttachmentFolder(context, note.path, file.name);
    if (attachmentFolder !== '' && isInFolder(file.path, attachmentFolder)) {
      result.push({ file, oldPath: file.path, relativePath: file.path.slice(attachmentFolder.length + 1), root: 'attachments' });
    } else if (noteFolder === '' ? dirname(file.path) === '' : isInFolder(file.path, noteFolder)) {
      result.push({ file, oldPath: file.path, relativePath: noteFolder === '' ? file.path : file.path.slice(noteFolder.length + 1), root: 'note' });
    }
  }
  return result;
}

async function moveOwnAttachments(context: Context, note: TAbstractFile, oldNoteFolder: string, attachments: readonly OwnAttachment[]): Promise<string[]> {
  const { app, settings } = context;
  const noteFolder = dirname(note.path);
  const leftFolders: string[] = [];
  const moves: { file: TFile; newPath: string }[] = [];
  for (const { file, oldPath, relativePath, root } of attachments) {
    // The user may have moved the attachment together with the note.
    if (file.path !== oldPath || !app.vault.getFileByPath(oldPath) || !(note instanceof TFile) || (root === 'note' && noteFolder === oldNoteFolder)) {
      continue;
    }
    const newRoot = root === 'note' ? noteFolder : await getAttachmentFolder(context, note.path, file.name);
    const newPath = newRoot === '' ? relativePath : `${newRoot}/${relativePath}`;
    if (newPath === oldPath) {
      continue;
    }
    leftFolders.push(dirname(oldPath));
    const existing = app.vault.getFileByPath(newPath);
    if (existing && settings.data.shouldDeleteExistingFilesWhenMovingNote && await hasSameContent(context, file, existing)) {
      await retarget(context, note, file, existing);
      if (await waitUntilUnused(context, file)) {
        await app.fileManager.trashFile(file);
      }
      continue;
    }
    moves.push({ file, newPath });
  }
  await moveAll(context, moves);
  return leftFolders;
}
