import type { CachedMetadata, TAbstractFile } from 'obsidian';

import { TFile } from 'obsidian';

import type { Context } from './context.ts';

import { getAttachmentFolder, getLinkedAttachments, getSourcePaths, hasSameContent, isUnused, moveAll, retarget } from './attachments.ts';
import { waitUntilUnused } from './collect.ts';
import { cleanUpFolders } from './folders.ts';
import { getRefs, LinkSnapshot, resolveRef, sleep } from './links.ts';
import { chooseItems } from './modals.ts';
import { dirname, isInFolder } from './paths.ts';

const RENAME_HANDLER_PLUGIN_ID = 'advanced-rename-and-delete-handler';
/** A note that comes back within this time was replaced, by a sync or a `git` checkout for example, and not deleted. */
const DELETION_CHECK_DELAY = 1500;
/** Notes that are deleted together arrive one by one, and the user is asked about all of them at once. */
const DELETION_ASK_DELAY = 500;

/** Two plugins that act on one move would move attachments twice, so this one stands down while the other is enabled. */
export function isHandledElsewhere(context: Context): boolean {
  return context.app.plugins.enabledPlugins.has(RENAME_HANDLER_PLUGIN_ID);
}

/**
 * Wraps the two methods that every rename and move goes through. `fileManager.renameFile` is not enough: dragging files,
 * `Move file to…` and moving several files call `runAsyncLinkUpdate` and `vault.rename` themselves, and some plugins call
 * `vault.rename` alone. Returns a function that removes the wrappers.
 */
export function watchRenames(context: Context): () => void {
  const { fileManager, vault } = context.app;
  // Other plugins may wrap the same methods later. Then the wrappers stay in the chain, and only pass calls through.
  /* eslint-disable @typescript-eslint/unbound-method -- Called with their objects below. */
  const originalGetConfig = vault.getConfig;
  const originalRename = vault.rename;
  const originalRunAsyncLinkUpdate = fileManager.runAsyncLinkUpdate;
  /* eslint-enable @typescript-eslint/unbound-method -- The methods above are the only ones taken from their objects. */
  let isActive = true;
  let session: null | RenameSession = null;

  // Obsidian joins calls made while the callbacks run. Waiting in the queue then would block both forever.
  const isJoining = (): boolean => session !== null && Boolean(fileManager.inProgressUpdates);

  const runAsyncLinkUpdate: typeof originalRunAsyncLinkUpdate = async function runAndMoveAttachments(callback) {
    const run = (): Promise<void> => originalRunAsyncLinkUpdate.call(fileManager, callback);
    if (!isActive || isJoining()) {
      await run();
      return;
    }
    await context.enqueue(async () => {
      if (isHandledElsewhere(context)) {
        await run();
        return;
      }
      const current = new RenameSession(context);
      session = current;
      try {
        await run();
      } finally {
        session = null;
        current.allowQuestions();
      }
      await current.finish();
    });
  };

  const rename: typeof originalRename = async function renameWithAttachments(file, newPath) {
    const run = (): Promise<void> => originalRename.call(vault, file, newPath);
    if (session && isJoining()) {
      await session.rename(file, run);
    } else if (!isActive || isHandledElsewhere(context) || context.settings.isIgnored(file.path)) {
      await run();
    } else if (context.settings.data.shouldUpdateLinks) {
      await runAsyncLinkUpdate(() => rename.call(vault, file, newPath));
    } else {
      // Obsidian does not touch links here, and would ask about them if it were made to.
      await context.enqueue(async () => {
        const current = new RenameSession(context);
        await current.rename(file, run);
        await current.finish();
      });
    }
  };

  const getConfig: typeof originalGetConfig = function getConfigWithSilentUpdate(key) {
    return key === 'alwaysUpdateLinks' && isActive && context.silentUpdateCount > 0 ? true : originalGetConfig.call(vault, key);
  };

  fileManager.runAsyncLinkUpdate = runAsyncLinkUpdate;
  vault.getConfig = getConfig;
  vault.rename = rename;

  return () => {
    isActive = false;
    if (fileManager.runAsyncLinkUpdate === runAsyncLinkUpdate) {
      fileManager.runAsyncLinkUpdate = originalRunAsyncLinkUpdate;
    }
    if (vault.getConfig === getConfig) {
      vault.getConfig = originalGetConfig;
    }
    if (vault.rename === rename) {
      vault.rename = originalRename;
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
  // A base is written by the user, like a note, so it does not go with the note that shows it.
  const attachments = settings.data.shouldDeleteAttachmentsWithNote
    ? [...new Set(getRefs(cache).map((ref) => resolveRef(app, ref, path)))].filter((file): file is TFile => file !== null && !settings.isNote(file.path) && file.extension !== 'base')
    : [];
  await sleep(DELETION_CHECK_DELAY);
  const undecided = await context.enqueue(async () => {
    if (await app.vault.adapter.exists(path)) {
      return [];
    }
    await cleanUpFolders(context, [dirname(path)]);
    if (!settings.data.shouldAskBeforeDeletingAttachments) {
      await deleteUnused(context, attachments, path);
      return [];
    }
    const result: TFile[] = [];
    for (const attachment of attachments) {
      if (await isUnused(context, attachment, path)) {
        result.push(attachment);
      }
    }
    return result;
  });
  if (undecided.length > 0) {
    await askAboutDeletions(context, undecided);
  }
}

/** Asks once about the attachments of all the notes that were deleted at about the same time. Not in the queue, which must not wait for the user. */
async function askAboutDeletions(context: Context, attachments: readonly TFile[]): Promise<void> {
  const { app, undecidedAttachments } = context;
  for (const attachment of attachments) {
    undecidedAttachments.add(attachment);
  }
  if (context.isAskingAboutDeletions) {
    return;
  }
  context.isAskingAboutDeletions = true;
  try {
    while (undecidedAttachments.size > 0) {
      await sleep(DELETION_ASK_DELAY);
      if (context.isUnloaded) {
        return;
      }
      const files = [...undecidedAttachments].filter((file) => app.vault.getFileByPath(file.path) === file);
      undecidedAttachments.clear();
      if (files.length === 0) {
        continue;
      }
      const chosen = await chooseItems(app, {
        button: 'Delete',
        description: 'Nothing uses these attachments since their notes were deleted. Turn off those that you want to keep.',
        items: files.map((file) => ({ detail: '', title: file.path, value: file })),
        title: 'Delete the attachments too?'
      });
      await context.enqueue(() => deleteUnused(context, chosen));
    }
  } finally {
    context.isAskingAboutDeletions = false;
  }
}

async function deleteUnused(context: Context, attachments: readonly TFile[], deletedPath?: string): Promise<void> {
  const folders: string[] = [];
  for (const attachment of attachments) {
    if (await isUnused(context, attachment, deletedPath)) {
      folders.push(dirname(attachment.path));
      await context.app.fileManager.trashFile(attachment);
    }
  }
  await cleanUpFolders(context, folders);
}

/** Files that are renamed together. Their links and attachments are handled when all of them have moved. */
class RenameSession {
  private readonly context: Context;
  private isSilent = false;
  private readonly renames: Rename[] = [];

  public constructor(context: Context) {
    this.context = context;
  }

  /** Lets Obsidian ask about links again. */
  public allowQuestions(): void {
    if (this.isSilent) {
      this.isSilent = false;
      this.context.silentUpdateCount--;
    }
  }

  public async finish(): Promise<void> {
    const { shouldChangeNoteBacklinksDisplayText } = this.context.settings.data;
    for (const { file, isNote, oldName, snapshot } of this.renames) {
      const isRenamed = isNote && file instanceof TFile && file.basename !== oldName;
      await snapshot?.repair(isRenamed && shouldChangeNoteBacklinksDisplayText ? { oldName, target: file } : undefined);
    }
    for (const { attachments, attachmentSnapshot, file, oldFolder } of this.renames) {
      // Only the folders that attachments have left. A folder that the user emptied by moving a note is the user's to delete.
      const leftFolders = await moveOwnAttachments(this.context, file, oldFolder, attachments);
      await attachmentSnapshot?.repair();
      await cleanUpFolders(this.context, leftFolders);
    }
  }

  public async rename(file: TAbstractFile, run: () => Promise<void>): Promise<void> {
    const { app, settings } = this.context;
    const oldPath = file.path;
    if (settings.isIgnored(oldPath)) {
      await run();
      return;
    }
    const { shouldMoveAttachmentsWithNote, shouldUpdateLinks } = settings.data;
    const isNote = file instanceof TFile && settings.isNote(oldPath);
    const files = file instanceof TFile ? [file] : app.vault.getFiles().filter((other) => isInFolder(other.path, oldPath));
    const attachments = isNote && shouldMoveAttachmentsWithNote ? await getOwnAttachments(this.context, file) : [];
    const rename: Rename = {
      attachments,
      // The links to the attachments must stay right even when the user does not want other links updated.
      attachmentSnapshot: attachments.length > 0 ? new LinkSnapshot(app, attachments.map((attachment) => attachment.file)) : null,
      file,
      isNote,
      oldFolder: dirname(oldPath),
      oldName: file instanceof TFile ? file.basename : '',
      snapshot: shouldUpdateLinks ? new LinkSnapshot(app, files) : null
    };
    if (shouldUpdateLinks && !this.isSilent) {
      this.isSilent = true;
      this.context.silentUpdateCount++;
    }
    await run();
    this.renames.push(rename);
  }
}

interface Rename {
  readonly attachments: readonly OwnAttachment[];
  readonly attachmentSnapshot: LinkSnapshot | null;
  readonly file: TAbstractFile;
  readonly isNote: boolean;
  readonly oldFolder: string;
  readonly oldName: string;
  readonly snapshot: LinkSnapshot | null;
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
    if (settings.isIgnored(file.path) || settings.isShared(file.path) || (await getSourcePaths(context, file)).some((source) => source !== note.path)) {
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
