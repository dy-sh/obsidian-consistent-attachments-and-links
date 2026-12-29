import { MarkdownView, Notice, parseYaml, resolveSubpath, type TFile } from 'obsidian';

import type { Context } from './context.ts';

import { ensureFolder, getLinkedAttachments, getReportPath, REPORT_START } from './attachments.ts';
import { getDestination } from './collect.ts';
import { formatLinkText, type LinkText, parseLinkText } from './link-text.ts';
import { getExactTarget, getRefs, type Ref, resolveRef } from './links.ts';
import { findHiddenTwins, findIncompatible } from './names.ts';
import { dirname, relativePath } from './paths.ts';

/** Obsidian renders the report as one note, and a report of many megabytes makes it crash on every start. */
export const MAX_ENTRIES = 1000;

export class ReportSection {
  private readonly entries = new Map<string, string[]>();
  private readonly title: string;

  public constructor(title: string) {
    this.title = title;
  }

  public add(path: string, entry: string): void {
    const entries = this.entries.get(path);
    if (entries) {
      entries.push(entry);
    } else {
      this.entries.set(path, [entry]);
    }
  }

  public toMarkdown(reportPath: string): string {
    if (this.entries.size === 0) {
      return `# ${this.title}\n\nNo problems found\n\n`;
    }
    const lines = [`# ${this.title} (${String(this.entries.size)} ${this.entries.size === 1 ? 'file' : 'files'})`, ''];
    let count = 0;
    let omittedCount = 0;
    for (const [path, entries] of this.entries) {
      const shown = entries.slice(0, Math.max(0, MAX_ENTRIES - count));
      count += shown.length;
      omittedCount += entries.length - shown.length;
      if (shown.length > 0) {
        lines.push(`${getReportLink(path, reportPath)}:`, '', ...shown.map((entry) => `- ${entry}`), '');
      }
    }
    if (omittedCount > 0) {
      lines.push(`…and ${String(omittedCount)} more, not listed to keep this report small enough to open.`, '');
    }
    return `${lines.join('\n')}\n`;
  }
}

export async function checkConsistency(context: Context): Promise<void> {
  const { app, settings } = context;
  for (const leaf of app.workspace.getLeavesOfType('markdown')) {
    if (leaf.view instanceof MarkdownView) {
      await leaf.view.save();
    }
  }

  const reportPath = getReportPath(settings.data.consistencyReportFile);
  const oldReport = app.vault.getFileByPath(reportPath);
  const oldText = oldReport ? await app.vault.read(oldReport) : '';
  if (oldText.trim() !== '' && !oldText.trimStart().startsWith(`# ${REPORT_START}`)) {
    new Notice(`${reportPath} is not a consistency report, so it was not replaced. Choose another path for the report in the settings.`);
    return;
  }
  const badLinks = new ReportSection('Bad links');
  const badEmbeds = new ReportSection('Bad embeds');
  const wikiLinks = new ReportSection('Wiki links');
  const wikiEmbeds = new ReportSection('Wiki embeds');
  const badProperties = new ReportSection('Bad frontmatter links');
  const misplaced = new ReportSection('Misplaced attachments');
  const names = new ReportSection('Incompatible names');

  await context.forEach('Checking notes:', app.vault.getMarkdownFiles(), async (note) => {
    if (note.path === reportPath || settings.isIgnored(note.path) || !settings.isNote(note.path)) {
      return;
    }
    for (const ref of getRefs(app.metadataCache.getFileCache(note))) {
      const link = parseLinkText(ref.original);
      if (!link) {
        continue;
      }
      const entry = `${ref.key === null ? `line ${String(ref.line)}` : `property ${ref.key}`}: ${toCode(ref.original)}`;
      const problem = await getProblem(context, note, ref, link);
      if (problem !== null) {
        const section = ref.key === null ? (ref.isEmbed ? badEmbeds : badLinks) : badProperties;
        section.add(note.path, `${entry} (${problem})`);
      }
      if (link.isWiki && ref.key === null) {
        (ref.isEmbed ? wikiEmbeds : wikiLinks).add(note.path, entry);
      }
    }
    for (const attachment of await getLinkedAttachments(context, note)) {
      const destination = await getDestination(context, note, attachment);
      if (destination && !destination.isMentioned) {
        misplaced.add(note.path, `${toCode(destination.item.path)} belongs in ${toCode(destination.folder === '' ? '/' : destination.folder)}`);
      }
    }
  });
  for (const { conflictsWith, item, newName } of findIncompatible(context)) {
    const reason = conflictsWith ? `differs from ${toCode(conflictsWith.file.name)} only in letter case` : `would become ${toCode(newName)}`;
    names.add(item.path, `${toCode(item.file.name)} (${reason})`);
  }
  for (const { folder, names: twins } of await findHiddenTwins(context)) {
    const path = twins[0] ? `${folder === '/' ? '' : `${folder}/`}${twins[0].normalize('NFC')}` : folder;
    names.add(path, `${String(twins.length)} files on disk have this name in different forms of Unicode, and Obsidian shows only one. Rename the others outside Obsidian`);
  }

  const text = [badLinks, badEmbeds, wikiLinks, wikiEmbeds, badProperties, misplaced, names].map((section) => section.toMarkdown(reportPath)).join('');
  const existing = app.vault.getFileByPath(reportPath);
  await ensureFolder(context, dirname(reportPath));
  const report = existing ?? await app.vault.create(reportPath, '');
  await app.vault.process(report, () => text);
  const isOpen = app.workspace.getLeavesOfType('markdown').some((leaf) => leaf.view instanceof MarkdownView && leaf.view.file === report);
  if (!isOpen) {
    await app.workspace.getLeaf(false).openFile(report);
  }
  new Notice('The consistency report is ready.');
}

/** Why a link would not work outside Obsidian, or `null` when it would. */
async function getProblem(context: Context, note: TFile, ref: Ref, link: LinkText): Promise<null | string> {
  const { app } = context;
  const target = link.path === '' ? note : getExactTarget(app, link.path, note.path);
  if (!target) {
    const found = resolveRef(app, ref, note.path);
    return found ? `the path does not lead to ${found.path.replaceAll('`', '')}` : 'file not found';
  }
  if (link.subpath === '') {
    return null;
  }
  const isFound = await hasSubpath(context, target, safeDecode(link.subpath));
  return isFound ? null : 'no such heading, block or view';
}

async function hasSubpath(context: Context, file: TFile, subpath: string): Promise<boolean> {
  const { app } = context;
  switch (file.extension.toLowerCase()) {
    case 'base':
      return hasView(await app.vault.cachedRead(file), subpath.slice(1));
    case 'md': {
      const cache = app.metadataCache.getFileCache(file);
      return cache !== null && resolveSubpath(cache, subpath) !== null;
    }
    default:
      // `#page=2` for a PDF, `#t=30` for a video.
      return subpath.includes('=');
  }
}

function hasView(content: string, name: string): boolean {
  try {
    const base = parseYaml(content) as null | { views?: { name?: unknown }[] };
    return base?.views?.some((view) => view.name === name) ?? false;
  } catch {
    return false;
  }
}

function getReportLink(path: string, reportPath: string): string {
  return formatLinkText({
    isAngled: false,
    isEmbed: false,
    isWiki: false,
    path: relativePath(dirname(reportPath), path),
    separator: '|',
    subpath: '',
    text: path.replace(/[[\]\\]/g, String.raw`\$&`),
    title: ''
  });
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Code spans keep the report from linking to what it lists, so an attachment never looks used because of it. */
function toCode(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = '`'.repeat(longest + 1);
  const padding = longest > 0 ? ' ' : '';
  return `${fence}${padding}${text.replaceAll('\n', ' ')}${padding}${fence}`;
}
