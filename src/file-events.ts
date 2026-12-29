import type { CachedMetadata, TAbstractFile, TFolder } from 'obsidian';

import { Notice, TFile } from 'obsidian';

import type { Context } from './context.ts';

import { getAttachmentFolder, getItem, getItemSourcePaths, getLinkedAttachments, hasFixedMention, hasSameContent, isUnused, moveAll, retarget } from './attachments.ts';
import { waitUntilUnused } from './collect.ts';
import { retryWhileBusy } from './context.ts';
import { cleanUpFolders } from './folders.ts';
import { parseLinkText } from './link-text.ts';
import { type CoveredLinks, type FragileNote, getExactTarget, getRefs, isExactPath, LinkSnapshot, recordLinkWrite, resolveRef, sleep } from './links.ts';
import { chooseItems } from './modals.ts';
import { dirname, isInFolder } from './paths.ts';
import { PlainPathSnapshot } from './plain-path-snapshot.ts';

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
 * `vault.rename` alone. `trashFile` is what every command of Obsidian that deletes files calls, and what a sync does not.
 * Returns a function that removes the wrappers.
 */
export function watchFiles(context: Context): () => void {
  const { fileManager, vault } = context.app;
  // Other plugins may wrap the same methods later. Then the wrappers stay in the chain, and only pass calls through.
  /* eslint-disable @typescript-eslint/unbound-method -- Called with their objects below. */
  const originalGetConfig = vault.getConfig;
  const originalProcess = vault.process;
  const originalRename = vault.rename;
  const originalRunAsyncLinkUpdate = fileManager.runAsyncLinkUpdate;
  const originalTrashFile = fileManager.trashFile;
  const originalUpdateAllLinks = fileManager.updateAllLinks;
  /* eslint-enable @typescript-eslint/unbound-method -- The methods above are the only ones taken from their objects. */
  let isActive = true;
  let linkUpdateCount = 0;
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
        // Also when one of the files could not be moved, because the others were.
        await current.finish();
      }
    });
  };

  const rename: typeof originalRename = async function renameWithAttachments(file, newPath) {
    const run = (): Promise<void> => originalRename.call(vault, file, newPath);
    if (session && isJoining()) {
      await session.rename(file, newPath, run);
    } else if (!isActive || isHandledElsewhere(context) || context.settings.isIgnored(file.path)) {
      await run();
    } else if (context.settings.data.shouldUpdateLinks) {
      await runAsyncLinkUpdate(() => rename.call(vault, file, newPath));
    } else {
      // Obsidian does not touch links here, and would ask about them if it were made to.
      await context.enqueue(async () => {
        const current = new RenameSession(context);
        await current.rename(file, newPath, run);
        await current.finish();
      });
    }
  };

  const getConfig: typeof originalGetConfig = function getConfigWithSilentUpdate(key) {
    return key === 'alwaysUpdateLinks' && isActive && context.silentUpdateCount > 0 ? true : originalGetConfig.call(vault, key);
  };

  const process: typeof originalProcess = function processAndRecord(file, change, options) {
    const record: typeof change = (content) => {
      const newContent = change(content);
      recordLinkWrite(file, content, newContent);
      return newContent;
    };
    return originalProcess.call(vault, file, isActive && linkUpdateCount > 0 ? record : change, options);
  };

  const updateAllLinks: typeof originalUpdateAllLinks = async function updateAllLinksAndRecord(updates) {
    linkUpdateCount++;
    try {
      await originalUpdateAllLinks.call(fileManager, updates);
    } finally {
      linkUpdateCount--;
    }
  };

  const trashFile: typeof originalTrashFile = async function trashFileAndRemember(file) {
    const { path } = file;
    if (isActive) {
      context.rememberDeletion(path);
    }
    // Obsidian returns more than its typings say.
    const result = await originalTrashFile.call(fileManager, file);
    if (isActive) {
      context.rememberDeletion(path);
    }
    return result;
  };

  fileManager.runAsyncLinkUpdate = runAsyncLinkUpdate;
  fileManager.trashFile = trashFile;
  vault.getConfig = getConfig;
  vault.process = process;
  fileManager.updateAllLinks = updateAllLinks;
  vault.rename = rename;

  return () => {
    isActive = false;
    if (fileManager.runAsyncLinkUpdate === runAsyncLinkUpdate) {
      fileManager.runAsyncLinkUpdate = originalRunAsyncLinkUpdate;
    }
    if (fileManager.trashFile === trashFile) {
      fileManager.trashFile = originalTrashFile;
    }
    if (vault.getConfig === getConfig) {
      vault.getConfig = originalGetConfig;
    }
    if (fileManager.updateAllLinks === updateAllLinks) {
      fileManager.updateAllLinks = originalUpdateAllLinks;
    }
    if (vault.process === process) {
      vault.process = originalProcess;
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
  // A sync deletes a note that was moved on another device, and brings it back at the new path later, maybe much later.
  if (!context.isDeletedHere(path) || isHandledElsewhere(context) || settings.isIgnored(path) || !settings.isNote(path)) {
    return;
  }
  /** Whether the link is a path that leads to the file from the note, from the root of the vault, or not at all. */
  const linked = new Map<TFile, { isFromNote: boolean; isFromRoot: boolean }>();
  if (settings.data.shouldDeleteAttachmentsWithNote) {
    for (const ref of getRefs(cache)) {
      const file = resolveRef(app, ref, path);
      // A base is written by the user, like a note, so it does not go with the note that shows it.
      if (file && !settings.isNote(file.path) && file.extension !== 'base') {
        const known = linked.get(file);
        const linkPath = parseLinkText(ref.original)?.path ?? ref.link;
        const isFromNote = getExactTarget(app, linkPath, path) === file;
        linked.set(file, { isFromNote: isFromNote || known?.isFromNote === true, isFromRoot: known?.isFromRoot === true || isExactPath(app, linkPath, path, file) });
      }
    }
  }
  await sleep(DELETION_CHECK_DELAY);
  const undecided = await context.enqueue(async () => {
    if (await app.vault.adapter.exists(path)) {
      return [];
    }
    await cleanUpFolders(context, [dirname(path)]);
    const attachments: TFile[] = [];
    for (const [file, { isFromNote, isFromRoot }] of linked) {
      // When the attachment was deleted before the note, Obsidian finds a namesake in another folder, which was never the note's.
      if (isFromNote || (!context.deletedNames.has(file.name.toLowerCase()) && (isFromRoot || await isInPlace(context, path, file)))) {
        attachments.push(file);
      }
    }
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

/** Whether the attachment is where attachments of the note are, so that it is not a file that only has the name. */
async function isInPlace(context: Context, notePath: string, file: TFile): Promise<boolean> {
  const folders = [dirname(notePath), await getAttachmentFolder(context, notePath, file.name)];
  return folders.some((folder) => folder === '' ? dirname(file.path) === '' : isInFolder(file.path, folder));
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
      await context.trash(attachment);
    }
  }
  await cleanUpFolders(context, folders);
}

/** Files that are renamed together. Their links and attachments are handled when all of them have moved. */
class RenameSession {
  private readonly context: Context;
  private isClosed = false;
  private isSilent = false;
  private readonly covered: CoveredLinks = new Map();
  private readonly fragileNotes = new Map<TFile, FragileNote>();
  private readonly pending = new Set<Promise<void>>();
  private readonly renames: Rename[] = [];

  public constructor(context: Context) {
    this.context = context;
  }

  /** Lets Obsidian ask about links again. */
  public allowQuestions(): void {
    this.isClosed = true;
    if (this.isSilent) {
      this.isSilent = false;
      this.context.silentUpdateCount--;
    }
  }

  public async finish(): Promise<void> {
    // Another plugin may not have waited for its rename.
    await Promise.allSettled(this.pending);
    const { shouldChangeNoteBacklinksDisplayText } = this.context.settings.data;
    for (const { file, isNote, oldName, snapshot } of this.renames) {
      const isRenamed = isNote && file instanceof TFile && file.basename !== oldName;
      await this.attempt(async () => {
        await snapshot?.repair(isRenamed && shouldChangeNoteBacklinksDisplayText ? { oldName, target: file } : undefined);
      });
    }
    for (const { attachments, attachmentSnapshot, file, oldFolder } of this.renames) {
      await this.attempt(async () => {
        try {
          // Only the folders that attachments have left. A folder that the user emptied by moving a note is the user's to delete.
          await cleanUpFolders(this.context, await moveOwnAttachments(this.context, file, oldFolder, attachments));
        } finally {
          await attachmentSnapshot?.repair();
        }
      });
    }
    for (const { plainPaths } of this.renames) {
      await this.attempt(() => plainPaths.repair());
    }
  }

  public async rename(file: TAbstractFile, newPath: string, run: () => Promise<void>): Promise<void> {
    const task = this.renameNow(file, newPath, run);
    this.pending.add(task);
    await task;
  }

  /** A failure with one note must not leave the others half done. */
  private async attempt(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      console.error('Consistent Attachments and Links:', error);
      new Notice(`Consistent Attachments and Links: a move was not completed. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async renameNow(file: TAbstractFile, newPath: string, run: () => Promise<void>): Promise<void> {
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
    const { covered, fragileNotes } = this;
    const ownFiles = attachments.flatMap((attachment) => attachment.files);
    const snapshot = shouldUpdateLinks ? await LinkSnapshot.create(app, files, { covered, fragileNotes, newPaths: [newPath] }) : null;
    const rename: Rename = {
      attachments,
      // The links to the attachments must stay right even when the user does not want other links updated.
      attachmentSnapshot: attachments.length > 0 ? await LinkSnapshot.create(app, ownFiles, { covered, fragileNotes, newPaths: shouldUpdateLinks ? [newPath] : [] }) : null,
      file,
      isNote,
      oldFolder: dirname(oldPath),
      oldName: file instanceof TFile ? file.basename : '',
      plainPaths: await PlainPathSnapshot.create(this.context, shouldUpdateLinks ? [file, ...ownFiles] : ownFiles, this.renames.map(({ plainPaths }) => plainPaths)),
      snapshot
    };
    if (shouldUpdateLinks && !this.isSilent && !this.isClosed) {
      this.isSilent = true;
      this.context.silentUpdateCount++;
    }
    await retryWhileBusy(run);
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
  readonly plainPaths: PlainPathSnapshot;
  readonly snapshot: LinkSnapshot | null;
}

interface OwnAttachment {
  /** The file itself, or the folder that counts as one attachment. */
  readonly file: TFile | TFolder;
  readonly files: readonly TFile[];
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
  const seen = new Set<TAbstractFile>();
  for (const attachment of await getLinkedAttachments(context, note)) {
    const unit = getItem(context, attachment);
    const { files, item: file } = unit;
    if (seen.has(file)) {
      continue;
    }
    seen.add(file);
    if (settings.isIgnored(file.path) || settings.isShared(file.path) || isInFolder(note.path, file.path) || (await getItemSourcePaths(context, unit)).some((source) => source !== note.path)
      || await hasFixedMention(context, note, files)) {
      continue;
    }
    const attachmentFolder = await getAttachmentFolder(context, note.path, attachment.name);
    if (attachmentFolder !== '' && isInFolder(file.path, attachmentFolder)) {
      result.push({ file, files, oldPath: file.path, relativePath: file.path.slice(attachmentFolder.length + 1), root: 'attachments' });
    } else if (noteFolder === '' ? dirname(file.path) === '' : isInFolder(file.path, noteFolder)) {
      result.push({ file, files, oldPath: file.path, relativePath: noteFolder === '' ? file.path : file.path.slice(noteFolder.length + 1), root: 'note' });
    }
  }
  return result;
}

async function moveOwnAttachments(context: Context, note: TAbstractFile, oldNoteFolder: string, attachments: readonly OwnAttachment[]): Promise<string[]> {
  const { app, settings } = context;
  const noteFolder = dirname(note.path);
  const leftFolders: string[] = [];
  const moves: { file: TFile | TFolder; newPath: string }[] = [];
  for (const { file, oldPath, relativePath, root } of attachments) {
    // The user may have moved the attachment together with the note.
    if (file.path !== oldPath || !app.vault.getAbstractFileByPath(oldPath) || !(note instanceof TFile) || (root === 'note' && noteFolder === oldNoteFolder)) {
      continue;
    }
    const newRoot = root === 'note' ? noteFolder : await getAttachmentFolder(context, note.path, file.name);
    const newPath = newRoot === '' ? relativePath : `${newRoot}/${relativePath}`;
    if (newPath === oldPath) {
      continue;
    }
    leftFolders.push(dirname(oldPath));
    const existing = app.vault.getFileByPath(newPath);
    if (existing && file instanceof TFile && settings.data.shouldDeleteExistingFilesWhenMovingNote && await hasSameContent(context, file, existing)) {
      await retarget(context, note, file, existing);
      if (await waitUntilUnused(context, file)) {
        await context.trash(file);
      }
      continue;
    }
    moves.push({ file, newPath });
  }
  await moveAll(context, moves);
  return leftFolders;
}
