import { type App, Notice, type TFile } from 'obsidian';

import type { Context } from './context.ts';

import { getReportPath } from './attachments.ts';
import { formatLinkText, parseLinkText } from './link-text.ts';
import { editRefs, getLinkPath, getRefs, type PathStyle, type Ref, resolveRef } from './links.ts';
import { chooseTargets } from './modals.ts';
import { basename, dirname } from './paths.ts';

export interface BrokenLink {
  readonly candidates: readonly TFile[];
  readonly note: TFile;
  readonly ref: Ref;
}

const MAX_CANDIDATES = 20;

/** Links that open nothing in Obsidian, each with the files it may have meant. */
export async function findBrokenLinks(context: Context): Promise<BrokenLink[]> {
  const { app, settings } = context;
  const files = groupByName(app.vault.getFiles());
  const result: BrokenLink[] = [];
  await context.forEach('Looking for broken links:', app.vault.getMarkdownFiles(), (note) => {
    if (!settings.isIgnored(note.path) && settings.isNote(note.path) && note.path !== getReportPath(settings.data.consistencyReportFile)) {
      for (const ref of getRefs(app.metadataCache.getFileCache(note))) {
        const link = parseLinkText(ref.original);
        if (link && link.path !== '' && !resolveRef(app, ref, note.path)) {
          result.push({ candidates: getCandidates(files, link.path), note, ref });
        }
      }
    }
    return Promise.resolve();
  });
  return result;
}

export async function fixBrokenLinks(context: Context): Promise<void> {
  const { app } = context;
  const broken = await findBrokenLinks(context);
  if (broken.length === 0) {
    new Notice('No broken links found.');
    return;
  }
  const answers = await chooseTargets(app, broken);
  let count = 0;
  for (const note of new Set([...answers.keys()].map((link) => link.note))) {
    count += await editRefs(app, note, (ref) => {
      const answer = [...answers].find(([link]) => link.note === note && link.ref.original === ref.original);
      return answer ? getFixedLink(app, ref, note, answer[1]) : null;
    });
  }
  if (answers.size > 0) {
    new Notice(`Links fixed: ${String(count)}`);
  }
}

/** Ignores case, accents, separators and the ` 1` that Obsidian adds to a repeated name. */
export function getNameKey(path: string): string {
  const name = basename(path).toLowerCase();
  const extension = /\.(?!md$)[a-z0-9]{1,8}$/.exec(name)?.[0] ?? '';
  const stem = name.slice(0, name.length - extension.length).replace(/\.md$/, '');
  const key = stem.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\s_\-.,()]+/g, ' ').trim();
  return `${key === '' ? stem : key}${extension}`;
}

function getCandidates(files: ReadonlyMap<string, TFile[]>, path: string): TFile[] {
  const folders = new Set(dirname(path).toLowerCase().split('/'));
  const score = (file: TFile): number =>
    dirname(file.path).toLowerCase().split('/').filter((folder) => folders.has(folder)).length + (basename(path).toLowerCase() === file.name.toLowerCase() ? 1 : 0);
  return [...files.get(getNameKey(path)) ?? []]
    .sort((a, b) => score(b) - score(a) || a.path.localeCompare(b.path))
    .slice(0, MAX_CANDIDATES);
}

function getFixedLink(app: App, ref: Ref, note: TFile, target: TFile): null | string {
  const link = parseLinkText(ref.original);
  if (!link) {
    return null;
  }
  const style: PathStyle = link.isWiki ? 'obsidian' : 'relative';
  return formatLinkText({ ...link, path: getLinkPath(app, { isWiki: link.isWiki, sourcePath: note.path, style, target }) });
}

function groupByName(files: readonly TFile[]): Map<string, TFile[]> {
  const result = new Map<string, TFile[]>();
  for (const file of files) {
    const key = getNameKey(file.path);
    result.set(key, [...result.get(key) ?? [], file]);
  }
  return result;
}
