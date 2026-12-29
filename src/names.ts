import { Notice, type TAbstractFile, TFile, TFolder } from 'obsidian';

import type { Context } from './context.ts';

import { getFreePath } from './attachments.ts';
import { LinkSnapshot } from './links.ts';
import { chooseItems } from './modals.ts';
import { findNameProblems, findUnicodeTwins, type NameProblem } from './name-rules.ts';
import { basename, dirname } from './paths.ts';
import { PlainPathSnapshot } from './plain-path-snapshot.ts';

interface Item {
  readonly file: TAbstractFile;
  readonly isFile: boolean;
  readonly isFixed: boolean;
  readonly path: string;
}

/** The deepest files come first, so that renaming a folder does not change the paths still to be handled. */
export function findIncompatible(context: Context): NameProblem<Item>[] {
  const { app, settings } = context;
  const items = app.vault.getAllLoadedFiles().filter((file) => file.path !== '/')
    .map((file) => ({ file, isFile: file instanceof TFile, isFixed: settings.isIgnored(file.path), path: file.path }));
  const getDepth = (path: string): number => path.split('/').length;
  return findNameProblems(items, settings.data.treatAsAttachmentExtensions)
    .sort((a, b) => getDepth(b.item.path) - getDepth(a.item.path) || a.item.path.localeCompare(b.item.path));
}

/** Folders with files whose names differ only in the form of Unicode characters. Obsidian shows one file of each group. */
export async function findHiddenTwins(context: Context): Promise<{ folder: string; names: string[] }[]> {
  const { app, settings } = context;
  const result: { folder: string; names: string[] }[] = [];
  const folders = app.vault.getAllLoadedFiles().filter((file) => file instanceof TFolder && !settings.isIgnored(file.path));
  await context.forEach('Checking names:', folders, async ({ path }) => {
    const { files, folders: subfolders } = await app.vault.adapter.list(path);
    for (const names of findUnicodeTwins([...files, ...subfolders].map(basename))) {
      result.push({ folder: path, names });
    }
  });
  return result;
}

export async function fixIncompatibleNames(context: Context): Promise<void> {
  const { app } = context;
  const problems = findIncompatible(context);
  if (problems.length === 0) {
    new Notice('Every file and folder name works on all systems.');
    return;
  }
  const chosen = await chooseItems(app, {
    button: 'Rename',
    description: 'These names do not work on every system or in every link, or differ from another name only in letter case. The files will be renamed, and the links to them updated.',
    items: problems.map((problem) => ({
      detail: `→ ${problem.newName}${problem.conflictsWith ? ` (conflicts with ${problem.conflictsWith.file.name})` : ''}`,
      title: problem.item.path,
      value: problem
    })),
    title: 'Fix incompatible names'
  });
  let count = 0;
  const chosenPaths = new Set(chosen.map(({ item }) => item.path));
  const isChosen = (path: string): boolean => path !== '' && (chosenPaths.has(path) || isChosen(dirname(path)));
  const files = app.vault.getFiles().filter((other) => isChosen(other.path));
  const snapshot = await LinkSnapshot.create(app, files, { isThorough: true, newPaths: chosen.map(({ newName }) => newName) });
  const plainPaths = await PlainPathSnapshot.create(context, chosen.map(({ item }) => item.file));
  await context.forEach('Renaming:', chosen, async ({ item: { file }, newName }) => {
    const folder = dirname(file.path);
    await context.move(file, getFreePath(context, `${folder === '' ? '' : `${folder}/`}${newName}`));
    count++;
  });
  await snapshot.repair();
  await plainPaths.repair();
  if (chosen.length > 0) {
    new Notice(`Renamed: ${String(count)}`);
  }
}
