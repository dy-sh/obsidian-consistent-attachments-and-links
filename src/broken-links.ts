import { type App, Notice, parseFrontMatterAliases, type TFile } from 'obsidian';

import type { Context } from './context.ts';

import { getReportPath } from './attachments.ts';
import { formatLinkText, parseLinkText } from './link-text.ts';
import { editRefs, getLinkPath, getRefs, type PathStyle, type Ref, resolveRef } from './links.ts';
import { chooseTargets } from './modals.ts';
import { basename, dirname } from './paths.ts';

export interface Candidate {
  readonly file: TFile;
  /** What the link repeats: the name of the file, an alias of the note, or its title. */
  readonly match: 'alias' | 'name' | 'title';
}

export interface BrokenLink {
  /** The most likely ones come first. */
  readonly candidates: readonly Candidate[];
  readonly note: TFile;
  /** How many links with the same text come before this one in the note. */
  readonly occurrence: number;
  readonly ref: Ref;
}

const MAX_CANDIDATES = 20;

/** Links that open nothing in Obsidian, each with the files it may have meant. */
export async function findBrokenLinks(context: Context): Promise<BrokenLink[]> {
  const { app, settings } = context;
  const files = groupByName(app);
  const result: BrokenLink[] = [];
  await context.forEach('Looking for broken links:', app.vault.getMarkdownFiles(), (note) => {
    if (!settings.isIgnored(note.path) && settings.isNote(note.path) && note.path !== getReportPath(settings.data.consistencyReportFile)) {
      const refs = getRefs(app.metadataCache.getFileCache(note));
      for (const [index, ref] of refs.entries()) {
        const link = parseLinkText(ref.original);
        const occurrence = getOccurrence(refs, index);
        // The same link in several properties makes one row, because it is replaced in all of them.
        if (link && (ref.key === null || occurrence === 0) && link.path !== '' && !resolveRef(app, ref, note.path)) {
          result.push({ candidates: getCandidates(files, link.path), note, occurrence, ref });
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
    const lines = (await app.vault.read(note)).split('\n');
    count += await editRefs(app, note, (ref, index, refs) => {
      const answer = [...answers].find(([link]) => link.note === note && link.ref.original === ref.original
        && (ref.key === null ? link.ref.key === null && link.occurrence === getOccurrence(refs, index) : link.ref.key !== null));
      return answer ? getFixedLink(app, ref, note, answer[1], isInTable(app, ref, note, lines[ref.line - 1] ?? '')) : null;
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

function getCandidates(files: ReadonlyMap<string, Candidate[]>, path: string): Candidate[] {
  const folders = new Set(dirname(path).toLowerCase().split('/'));
  const matchScores = { alias: 200, name: 300, title: 100 };
  const score = ({ file, match }: Candidate): number =>
    matchScores[match] + dirname(file.path).toLowerCase().split('/').filter((folder) => folders.has(folder)).length
    + (basename(path).toLowerCase() === file.name.toLowerCase() ? 1 : 0);
  const sorted = [...files.get(getNameKey(path)) ?? []].sort((x, y) => score(y) - score(x) || x.file.path.localeCompare(y.file.path));
  return sorted.filter((candidate, index) => sorted.findIndex((other) => other.file === candidate.file) === index).slice(0, MAX_CANDIDATES);
}

/** Counts text links and properties apart. */
function getOccurrence(refs: readonly Ref[], index: number): number {
  const ref = refs[index];
  return refs.slice(0, index).filter((other) => other.original === ref?.original && (other.key === null) === (ref.key === null)).length;
}

function getFixedLink(app: App, ref: Ref, note: TFile, target: TFile, isTable: boolean): null | string {
  const link = parseLinkText(ref.original);
  if (!link) {
    return null;
  }
  const style: PathStyle = link.isWiki ? 'obsidian' : 'relative';
  // `[[Alias]]` becomes `[[Note|Alias]]`, so that the text reads as before.
  const isRenamed = link.isWiki && !link.isEmbed && link.text === null && link.subpath === '' && ref.key === null && !isTable && getNameKey(link.path) !== getNameKey(target.path);
  return formatLinkText({ ...link, text: isRenamed ? basename(link.path) : link.text, path: getLinkPath(app, { isWiki: link.isWiki, sourcePath: note.path, style, target }) });
}

/** A `|` would start a new cell there. */
function isInTable(app: App, ref: Ref, note: TFile, line: string): boolean {
  // Obsidian lists only the outermost blocks, so a table in a callout is known by its line.
  if (line.replaceAll(ref.original, '').includes('|')) {
    return true;
  }
  const start = ref.range?.start ?? 0;
  return app.metadataCache.getFileCache(note)?.sections?.some(({ position, type }) => type === 'table' && position.start.offset <= start && start < position.end.offset) ?? false;
}

function groupByName(app: App): Map<string, Candidate[]> {
  const result = new Map<string, Candidate[]>();
  const add = (name: string, candidate: Candidate): void => {
    const key = getNameKey(name);
    const group = result.get(key);
    if (group) {
      group.push(candidate);
    } else {
      result.set(key, [candidate]);
    }
  };
  for (const file of app.vault.getFiles()) {
    add(file.path, { file, match: 'name' });
  }
  for (const file of app.vault.getMarkdownFiles()) {
    const cache = app.metadataCache.getFileCache(file);
    // An alias can contain a slash, which is not a folder there.
    for (const alias of parseFrontMatterAliases(cache?.frontmatter ?? null) ?? []) {
      add(alias.replaceAll('/', ' '), { file, match: 'alias' });
    }
    const property: unknown = cache?.frontmatter?.['title'];
    const heading = cache?.headings?.find(({ level }) => level === 1)?.heading;
    for (const title of [property, heading]) {
      if (typeof title === 'string' && title.trim() !== '') {
        add(title.replaceAll('/', ' '), { file, match: 'title' });
      }
    }
  }
  return result;
}
