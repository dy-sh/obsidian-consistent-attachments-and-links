import { Notice, type TAbstractFile, TFile } from 'obsidian';

import type { Context } from './context.ts';

import { getFreePath } from './attachments.ts';
import { LinkSnapshot } from './links.ts';
import { chooseItems } from './modals.ts';
import { dirname, isInFolder, splitExtension } from './paths.ts';

const RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
// eslint-disable-next-line no-control-regex -- Windows forbids control characters.
const FORBIDDEN_CHARACTERS = /[\u0000-\u001F<>:"/\\|?*]+/g;
/** Obsidian cannot link to a name with one of these. */
const LINK_CHARACTERS = /[#^[\]]+/g;

/** Returns a name that every system and every link accepts. It is the same name when nothing is wrong with it. */
export function getPortableName(name: string, isFile: boolean): string {
  const { extension, stem } = isFile ? splitExtension(name) : { extension: '', stem: name };
  const clean = (text: string): string => text.normalize('NFC').replace(FORBIDDEN_CHARACTERS, '-').replace(LINK_CHARACTERS, '-');
  // Windows drops trailing dots and spaces, and reserves some names whatever follows their first dot.
  let result = clean(stem).replace(/^ +/, '');
  let end = clean(extension).replace(/[. ]+$/, '');
  if (end === '') {
    result = result.replace(/[. ]+$/, '');
    end = '';
  }
  if (result === '') {
    result = 'Untitled';
  }
  if (RESERVED_NAME.test(result.split('.')[0]?.trimEnd() ?? '')) {
    result = `_${result}`;
  }
  return result + end;
}

/** Files and folders whose names some system or sync service would refuse, the deepest first. */
export function findIncompatible(context: Context): TAbstractFile[] {
  return context.app.vault.getAllLoadedFiles()
    .filter((file) => file.path !== '/' && !context.settings.isIgnored(file.path) && getPortableName(file.name, file instanceof TFile) !== file.name)
    .sort((a, b) => b.path.split('/').length - a.path.split('/').length || a.path.localeCompare(b.path));
}

export async function fixIncompatibleNames(context: Context): Promise<void> {
  const { app } = context;
  const files = findIncompatible(context);
  if (files.length === 0) {
    new Notice('Every file and folder name works on all systems.');
    return;
  }
  const chosen = await chooseItems(app, {
    button: 'Rename',
    description: 'These names do not work on every system or in every link. The files will be renamed, and the links to them updated.',
    items: files.map((file) => ({ detail: `→ ${getPortableName(file.name, file instanceof TFile)}`, title: file.path, value: file })),
    title: 'Fix incompatible names'
  });
  let count = 0;
  const snapshot = new LinkSnapshot(app, app.vault.getFiles().filter((other) => chosen.some((file) => other === file || isInFolder(other.path, file.path))), true);
  await context.forEach('Renaming:', chosen, async (file) => {
    const folder = dirname(file.path);
    const newPath = getFreePath(context, `${folder === '' ? '' : `${folder}/`}${getPortableName(file.name, file instanceof TFile)}`);
    await context.move(file, newPath);
    count++;
  });
  await snapshot.repair();
  if (chosen.length > 0) {
    new Notice(`Renamed: ${String(count)}`);
  }
}
