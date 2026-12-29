import { Notice, type TFile } from 'obsidian';

import type { Context } from './context.ts';

import { getReportPath, getUnitFolderPath, isUnused } from './attachments.ts';
import { cleanUpFolders } from './folders.ts';
import { chooseItems } from './modals.ts';
import { dirname } from './paths.ts';

/** These are written by the user, so they are never attachments. */
const DOCUMENT_EXTENSIONS: ReadonlySet<string> = new Set(['base', 'canvas', 'md']);

/** Lists the attachments that nothing uses, and deletes those that the user selects. Nothing is selected at first. */
export async function deleteUnusedAttachments(context: Context): Promise<void> {
  const { app } = context;
  const unused = await findUnusedAttachments(context);
  if (unused.length === 0) {
    new Notice('No unused attachments found.');
    return;
  }
  const chosen = await chooseItems(app, {
    button: 'Delete selected',
    description: 'No note, canvas or base uses these files. Some may still be of use to you, such as documents that you only keep in the vault, so select what to delete. Deleted files go where Obsidian is set to put them.',
    isEmptyAtFirst: true,
    items: unused.map((file) => ({ detail: formatSize(file.stat.size), title: file.path, value: file })),
    title: 'Delete unused attachments'
  });
  if (chosen.length === 0) {
    return;
  }
  const leftFolders: string[] = [];
  await context.waitForIndex();
  await context.forEach('Deleting:', chosen, async (file) => {
    // The vault may have changed while the window was open.
    if (await isUnused(context, file)) {
      const folder = dirname(file.path);
      await app.fileManager.trashFile(file);
      leftFolders.push(folder);
    }
  });
  await cleanUpFolders(context, leftFolders);
  new Notice(`Deleted: ${String(leftFolders.length)}`);
}

async function findUnusedAttachments(context: Context): Promise<TFile[]> {
  const { app, settings } = context;
  const reportPath = getReportPath(settings.data.consistencyReportFile);
  const linkedPaths = new Set(Object.entries(app.metadataCache.resolvedLinks).filter(([source]) => source !== reportPath).flatMap(([, targets]) => Object.keys(targets)));
  // A file in a folder that counts as one attachment may be used by the other files there.
  const files = app.vault.getFiles().filter(({ extension, path }) => !DOCUMENT_EXTENSIONS.has(extension.toLowerCase()) && !linkedPaths.has(path)
    && !settings.isExcludedFromCollecting(path) && getUnitFolderPath(context, path) === null);
  const result: TFile[] = [];
  await context.forEach('Looking for unused attachments:', files, async (file) => {
    if (await isUnused(context, file)) {
      result.push(file);
    }
  });
  return result.sort((a, b) => a.path.localeCompare(b.path));
}

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${String(Math.ceil(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
