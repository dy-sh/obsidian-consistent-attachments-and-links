import { TFolder } from 'obsidian';

import type { Context } from './context.ts';

import { dirname } from './paths.ts';

/** Deletes every empty folder in the vault. Folders that start with a dot, such as `.git`, are never entered. */
export async function deleteEmptyFolders(context: Context): Promise<number> {
  return await deleteEmptyIn(context, context.app.vault.getRoot());
}

/** Applies the `Empty folder behavior` setting to folders that files have just left. */
export async function cleanUpFolders(context: Context, paths: Iterable<string>): Promise<void> {
  const behavior = context.settings.data.emptyFolderBehavior;
  if (behavior === 'Keep') {
    return;
  }
  for (const path of new Set(paths)) {
    let current = path;
    while (current !== '') {
      const folder = context.app.vault.getFolderByPath(current);
      if (folder && (context.settings.isIgnored(current) || !await deleteIfEmpty(context, folder))) {
        break;
      }
      if (behavior === 'Delete') {
        break;
      }
      current = dirname(current);
    }
  }
}

async function deleteEmptyIn(context: Context, folder: TFolder): Promise<number> {
  let count = 0;
  for (const child of [...folder.children]) {
    if (child instanceof TFolder && !child.name.startsWith('.')) {
      count += await deleteEmptyIn(context, child);
      if (!context.settings.isIgnored(child.path) && await deleteIfEmpty(context, child)) {
        count++;
      }
    }
  }
  return count;
}

async function deleteIfEmpty(context: Context, folder: TFolder): Promise<boolean> {
  if (folder.isRoot() || folder.children.length > 0) {
    return false;
  }
  // The disk is asked too, because Obsidian does not list hidden files.
  const { files, folders } = await context.app.vault.adapter.list(folder.path);
  if (files.length > 0 || folders.length > 0) {
    return false;
  }
  await context.app.fileManager.trashFile(folder);
  return true;
}
