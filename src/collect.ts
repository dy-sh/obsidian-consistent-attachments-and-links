import type { TAbstractFile, TFile, TFolder } from 'obsidian';

import { Notice } from 'obsidian';

import type { Context } from './context.ts';

import { canRetarget, ensureFolder, getAttachmentFolder, getFreePath, getItem, getItemSourcePaths, getLinkedAttachments, getMentioningPaths, getSourcePaths, isReport, moveAll, retarget } from './attachments.ts';
import { cleanUpFolders } from './folders.ts';
import { parseLinkText } from './link-text.ts';
import { getRefs, isExactPath, resolveRef } from './links.ts';
import { askSharedAttachment, chooseItems } from './modals.ts';
import { dirname, isInFolder } from './paths.ts';

/** What the user agreed to collect: for each note, files and folders that count as one attachment. */
export type CollectingPlan = ReadonlyMap<TFile, ReadonlySet<TAbstractFile>>;

interface Placement {
  /** The folder where the item belongs. */
  readonly folder: string;
  readonly isMentioned: boolean;
  /** The attachment itself, or the folder that counts as one attachment. */
  readonly item: TFile | TFolder;
  /** The other notes that use the attachment. */
  readonly otherSources: readonly string[];
}

/** Shows what collecting would move, and moves what the user left selected. */
export async function collectWithReview(context: Context, notes: readonly TFile[]): Promise<void> {
  const { app, settings } = context;
  const mode = settings.data.collectAttachmentUsedByMultipleNotesMode;
  const sharedNotes = { Cancel: 'collecting would stop here', Copy: 'this note gets a copy', Move: 'the links in all of them are updated', Prompt: 'you will be asked what to do', Skip: '' };
  const items: { detail: string; title: string; value: { item: TAbstractFile; note: TFile } }[] = [];
  await context.forEach('Looking for attachments to collect:', notes, async (note) => {
    const seen = new Set<TAbstractFile>();
    for (const attachment of await getCollectable(context, note)) {
      const placement = await getPlacement(context, note, attachment);
      if (!placement || placement.isMentioned || seen.has(placement.item) || (placement.otherSources.length > 0 && mode === 'Skip')) {
        continue;
      }
      const { folder, item, otherSources } = placement;
      seen.add(item);
      items.push({
        detail: `→ ${folder === '' ? '/' : folder}, for ${note.path}${otherSources.length === 0 ? '' : ` (used by several notes: ${sharedNotes[mode]})`}`,
        title: item.path,
        value: { item, note }
      });
    }
  });
  if (items.length === 0) {
    // Says why nothing is moved.
    await collectAttachments(context, notes, { plan: new Map() });
    return;
  }
  const chosen = await chooseItems(app, {
    button: 'Collect',
    description: 'These attachments will be moved to the folders where they belong, and the links to them updated. This cannot be undone, so back up your vault first.',
    items,
    title: 'Collect attachments'
  });
  if (chosen.length === 0) {
    return;
  }
  const plan = new Map<TFile, Set<TAbstractFile>>();
  for (const { item, note } of chosen) {
    plan.set(note, (plan.get(note) ?? new Set()).add(item));
  }
  await context.waitForIndex();
  await collectAttachments(context, [...plan.keys()], { plan });
}

/** Moves the attachments of the notes into the folders where they belong. */
export async function collectAttachments(context: Context, notes: readonly TFile[], options: { readonly isAutomatic?: boolean; readonly plan?: CollectingPlan } = {}): Promise<void> {
  const { app, settings } = context;
  const { isAutomatic = false, plan } = options;
  let mode = settings.data.collectAttachmentUsedByMultipleNotesMode;
  if (isAutomatic && mode === 'Prompt') {
    mode = 'Skip';
  }
  let isCancelled = false;
  let movedCount = 0;
  const kept = new Set<string>();

  await context.forEach('Collecting attachments:', notes, async (note) => {
    if (isCancelled) {
      return;
    }
    const moves = new Map<string, { file: Parameters<Context['move']>[0]; newPath: string }>();
    const leftFolders: string[] = [];

    for (const attachment of await getCollectable(context, note)) {
      const placement = await getPlacement(context, note, attachment);
      if (!placement) {
        continue;
      }
      const { folder, item, otherSources: sources } = placement;
      if (placement.isMentioned) {
        kept.add(attachment.path);
        continue;
      }
      if (plan && plan.get(note)?.has(item) !== true) {
        continue;
      }
      // When the folder contains the time, for example, it is a new one after every edit, and collecting would never end.
      if (isAutomatic && (context.collectedAutomatically.get(attachment) === note || !isLinkCertain(context, note, attachment))) {
        continue;
      }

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
    new Notice(kept.size === 0 ? result : `${result}\nLeft in place, because HTML, a base, a code block or the text of a property names them: ${String(kept.size)}`);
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
    const unit = getItem(context, attachment);
    const { files, item } = unit;
    let mentioningPath: string | undefined;
    for (const file of files) {
      mentioningPath ??= (await getMentioningPaths(context, file))[0];
    }
    if (mentioningPath !== undefined) {
      new Notice(`${attachment.path} is named in HTML, a base, a code block or the text of a property in ${mentioningPath}, so it stays where it is.`);
      return;
    }
    const notes = (await getItemSourcePaths(context, unit)).map((path) => app.vault.getFileByPath(path)).filter((note): note is TFile => note !== null);
    const [firstNote] = notes;
    if (!firstNote) {
      new Notice(`${attachment.path} is not used by any note, so it stays where it is.`);
      return;
    }

    const oldFolder = dirname(item.path);
    const folders = new Map<string, TFile[]>();
    for (const note of notes) {
      const folder = await getAttachmentFolder(context, note.path, attachment.name);
      folders.set(folder, [...folders.get(folder) ?? [], note]);
    }

    const [onlyFolder] = folders.keys();
    if (folders.size === 1 && onlyFolder !== undefined) {
      if (onlyFolder !== oldFolder && !isInFolder(onlyFolder, item.path)) {
        await moveAll(context, [{ file: item, newPath: `${onlyFolder === '' ? '' : `${onlyFolder}/`}${item.name}` }]);
        await cleanUpFolders(context, [oldFolder]);
      }
      return;
    }

    if (item !== attachment) {
      new Notice(`${attachment.path} is in a folder that counts as one attachment and that several notes use, so it stays where it is.`);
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
      const ready: TFile[] = [];
      for (const note of folderNotes) {
        if (await canRetarget(context, note, attachment)) {
          ready.push(note);
        }
      }
      // The text of a card in a canvas keeps using the original.
      if (ready.length === 0) {
        continue;
      }
      const copy = await copyFile(context, attachment, folder);
      for (const note of ready) {
        await retarget(context, note, attachment, copy);
      }
    }
    if (!folders.has(oldFolder) && await waitUntilUnused(context, attachment)) {
      await context.trash(attachment);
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

/** Whether a link names the attachment by its name or its exact path. Otherwise the right file may not have arrived from a sync yet, and this is a namesake. */
function isLinkCertain(context: Context, note: TFile, attachment: TFile): boolean {
  const { app } = context;
  const paths = getRefs(app.metadataCache.getFileCache(note)).filter((ref) => resolveRef(app, ref, note.path) === attachment).map((ref) => parseLinkText(ref.original)?.path ?? ref.link);
  return paths.length === 0 || paths.some((path) => !path.includes('/') || isExactPath(app, path, note.path, attachment));
}

/** The attachments of a note, or nothing when the note is not one to collect for. */
async function getCollectable(context: Context, note: TFile): Promise<TFile[]> {
  const { settings } = context;
  const isExcluded = settings.isIgnored(note.path) || !settings.isNote(note.path) || isReport(context, note.path);
  return isExcluded ? [] : await getLinkedAttachments(context, note);
}

/** Where an attachment of the note belongs, or `null` when it is there already or must not be moved. */
export async function getDestination(context: Context, note: TFile, attachment: TFile): Promise<null | Pick<Placement, 'folder' | 'isMentioned' | 'item'>> {
  const { settings } = context;
  const folder = await getAttachmentFolder(context, note.path, attachment.name);
  const { files, item } = getItem(context, attachment);
  if (settings.isExcludedFromCollecting(attachment.path) || settings.isShared(attachment.path) || dirname(item.path) === folder || isInFolder(folder, item.path) || isInFolder(note.path, item.path)) {
    return null;
  }
  return { folder, isMentioned: await isAnyMentioned(context, files), item };
}

async function getPlacement(context: Context, note: TFile, attachment: TFile): Promise<null | Placement> {
  const destination = await getDestination(context, note, attachment);
  if (!destination) {
    return null;
  }
  const sources = destination.isMentioned ? [] : await getItemSourcePaths(context, getItem(context, attachment));
  return { ...destination, otherSources: sources.filter((path) => path !== note.path) };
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
