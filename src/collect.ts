import type { TFile } from 'obsidian';

import { Notice } from 'obsidian';

import type { Context } from './context.ts';

import { ensureFolder, getAttachmentFolder, getFreePath, getLinkedAttachments, getMentioningPaths, getReportPath, getSourcePaths, moveAll, retarget } from './attachments.ts';
import { cleanUpFolders } from './folders.ts';
import { askSharedAttachment } from './modals.ts';
import { basename, dirname, isInFolder } from './paths.ts';

/** Moves the attachments of the notes into the folders where they belong. */
export async function collectAttachments(context: Context, notes: readonly TFile[], isAutomatic = false): Promise<void> {
  const { app, settings } = context;
  let mode = settings.data.collectAttachmentUsedByMultipleNotesMode;
  if (isAutomatic && mode === 'Prompt') {
    mode = 'Skip';
  }
  let isCancelled = false;
  let movedCount = 0;
  const kept = new Set<string>();

  await context.forEach('Collecting attachments:', notes, async (note) => {
    if (isCancelled || settings.isIgnored(note.path) || !settings.isNote(note.path) || note.path === getReportPath(settings.data.consistencyReportFile)) {
      return;
    }
    const moves = new Map<string, { file: Parameters<Context['move']>[0]; newPath: string }>();
    const leftFolders: string[] = [];

    for (const attachment of await getLinkedAttachments(context, note)) {
      const folder = await getAttachmentFolder(context, note.path, attachment.name);
      const unitPath = getUnitFolderPath(context, attachment.path);
      const item = (unitPath !== null && app.vault.getFolderByPath(unitPath)) || attachment;
      if (settings.isExcludedFromCollecting(attachment.path) || settings.isShared(attachment.path) || dirname(item.path) === folder || isInFolder(folder, item.path) || isInFolder(note.path, item.path)) {
        continue;
      }

      // When the folder contains the time, for example, it is a new one after every edit, and collecting would never end.
      if (isAutomatic && context.collectedAutomatically.get(attachment) === note) {
        continue;
      }

      if (await isAnyMentioned(context, item === attachment ? [attachment] : app.vault.getFiles().filter((file) => isInFolder(file.path, item.path)))) {
        kept.add(attachment.path);
        continue;
      }

      const sources = (await getSourcePaths(context, attachment)).filter((path) => path !== note.path);
      if (sources.length > 0) {
        let action = mode;
        if (action === 'Prompt') {
          const answer = await askSharedAttachment(app, { actions: ['Skip', 'Move', 'Copy', 'Cancel'], attachmentPath: attachment.path, notePaths: [note.path, ...sources] });
          action = answer.action;
          if (answer.isForAll) {
            mode = action;
          }
        }
        if (action === 'Cancel') {
          isCancelled = true;
          new Notice(`Collecting attachments was cancelled: ${attachment.path} is used by several notes.`);
          return;
        }
        // A copy of one file taken out of its unit folder would be exactly the broken attachment the setting prevents.
        if (action === 'Skip' || (action === 'Copy' && item !== attachment)) {
          continue;
        }
        if (action === 'Copy') {
          await copyFor(context, attachment, note, folder);
          // The last note that uses the original must be seen as its only user, and move it instead of copying.
          await context.waitForIndex();
          movedCount++;
          continue;
        }
      }
      if (isAutomatic) {
        context.collectedAutomatically.set(attachment, note);
      }
      moves.set(item.path, { file: item, newPath: `${folder === '' ? '' : `${folder}/`}${item.name}` });
      leftFolders.push(dirname(item.path));
    }

    movedCount += moves.size;
    await moveAll(context, [...moves.values()]);
    await cleanUpFolders(context, leftFolders);
  });

  if (!isAutomatic) {
    const result = movedCount === 0 ? 'No attachments had to be moved.' : `Attachments collected: ${String(movedCount)}`;
    new Notice(kept.size === 0 ? result : `${result}\nLeft in place, because HTML, a base or the text of a property names them: ${String(kept.size)}`);
  }
}

/** Moves attachments, chosen by the user, to the folders of the notes that use them. */
export async function moveToProperFolder(context: Context, attachments: readonly TFile[]): Promise<void> {
  const { app, settings } = context;
  let mode = settings.data.moveAttachmentToProperFolderUsedByMultipleNotesMode;
  let isCancelled = false;

  await context.forEach('Moving attachments:', attachments, async (attachment) => {
    if (isCancelled || settings.isIgnored(attachment.path)) {
      return;
    }
    if (settings.isShared(attachment.path)) {
      new Notice(`${attachment.path} is in a shared attachment folder, so it stays where it is.`);
      return;
    }
    const [mentioningPath] = await getMentioningPaths(context, attachment);
    if (mentioningPath !== undefined) {
      new Notice(`${attachment.path} is named in HTML, a base or the text of a property in ${mentioningPath}, so it stays where it is.`);
      return;
    }
    const notes = (await getSourcePaths(context, attachment)).map((path) => app.vault.getFileByPath(path)).filter((note): note is TFile => note !== null);
    const [firstNote] = notes;
    if (!firstNote) {
      new Notice(`${attachment.path} is not used by any note, so it stays where it is.`);
      return;
    }

    const oldFolder = dirname(attachment.path);
    const folders = new Map<string, TFile[]>();
    for (const note of notes) {
      const folder = await getAttachmentFolder(context, note.path, attachment.name);
      folders.set(folder, [...folders.get(folder) ?? [], note]);
    }

    const [onlyFolder] = folders.keys();
    if (folders.size === 1 && onlyFolder !== undefined) {
      if (onlyFolder !== oldFolder) {
        await moveAll(context, [{ file: attachment, newPath: `${onlyFolder === '' ? '' : `${onlyFolder}/`}${attachment.name}` }]);
        await cleanUpFolders(context, [oldFolder]);
      }
      return;
    }

    let action = mode;
    if (action === 'Prompt') {
      const answer = await askSharedAttachment(app, { actions: ['Skip', 'CopyAll', 'Cancel'], attachmentPath: attachment.path, notePaths: notes.map((note) => note.path) });
      action = answer.action;
      if (answer.isForAll) {
        mode = action;
      }
    }
    if (action === 'Cancel') {
      isCancelled = true;
      return;
    }
    if (action !== 'CopyAll') {
      return;
    }
    // One copy per folder: notes that share a folder keep sharing the file. The original stays only where it belongs.
    for (const [folder, folderNotes] of folders) {
      if (folder === oldFolder) {
        continue;
      }
      const copy = await copyFile(context, attachment, folder);
      for (const note of folderNotes) {
        await retarget(context, note, attachment, copy);
      }
    }
    if (!folders.has(oldFolder) && await waitUntilUnused(context, attachment)) {
      await app.fileManager.trashFile(attachment);
      await cleanUpFolders(context, [oldFolder]);
    }
  });
}

/** Whether nothing links to the file any more. Obsidian needs a moment to index the notes that were just edited. */
export async function waitUntilUnused(context: Context, file: TFile): Promise<boolean> {
  for (let attempt = 0; attempt < 30; attempt++) {
    if ((await getSourcePaths(context, file)).length === 0) {
      return true;
    }
    await new Promise((resolve) => {
      window.setTimeout(resolve, 100);
    });
  }
  return false;
}

async function isAnyMentioned(context: Context, files: readonly TFile[]): Promise<boolean> {
  for (const file of files) {
    if ((await getMentioningPaths(context, file)).length > 0) {
      return true;
    }
  }
  return false;
}

async function copyFile(context: Context, attachment: TFile, folder: string): Promise<TFile> {
  await ensureFolder(context, folder);
  const { vault } = context.app;
  // `vault.copy` is public only since Obsidian 1.8.7.
  return await vault.createBinary(getFreePath(context, `${folder === '' ? '' : `${folder}/`}${attachment.name}`), await vault.readBinary(attachment));
}

async function copyFor(context: Context, attachment: TFile, note: TFile, folder: string): Promise<void> {
  await retarget(context, note, attachment, await copyFile(context, attachment, folder));
}

/** The outermost folder around the attachment that the user marked as a single unit. */
function getUnitFolderPath(context: Context, attachmentPath: string): null | string {
  const segments = dirname(attachmentPath).split('/');
  for (let length = 1; length <= segments.length; length++) {
    const path = segments.slice(0, length).join('/');
    if (path !== '' && basename(path) !== '' && context.settings.isAttachmentUnitFolder(path)) {
      return path;
    }
  }
  return null;
}
