import type { App, TFile } from 'obsidian';

import { Notice } from 'obsidian';

import type { Context } from './context.ts';

import { decodePath, formatLinkText, type LinkText, parseLinkText, toMarkdownLink, toWikilink } from './link-text.ts';
import { editRefs, getLinkPath, getRefs, isInTable, type Ref, resolveRef } from './links.ts';

export interface Conversion {
  readonly isEmbed: boolean;
  readonly kind: 'to-markdown' | 'to-relative' | 'to-wiki';
}

const TITLES: Record<Conversion['kind'], string> = {
  'to-markdown': 'Replacing wikilinks:',
  'to-relative': 'Converting paths:',
  'to-wiki': 'Replacing Markdown links:'
};

/** Rewrites links, or embeds, in the given notes. Links in properties stay, because Obsidian reads only wikilinks there. */
export async function convertLinks(context: Context, notes: readonly TFile[], conversion: Conversion): Promise<void> {
  const { app, settings } = context;
  let linkCount = 0;
  let keptCount = 0;
  const linkedHeadings = getLinkedHeadings(app);
  let noteCount = 0;
  await context.forEach(TITLES[conversion.kind], notes, async (note) => {
    // The links inside a drawing belong to the plugin that made it.
    if (note.extension !== 'md' || settings.isIgnored(note.path) || !settings.isNote(note.path)) {
      return;
    }
    let keptInNote = 0;
    const headingLines = new Set((app.metadataCache.getFileCache(note)?.headings ?? []).filter(({ heading }) => linkedHeadings.has(getLetters(heading))).map(({ position }) => position.start.line + 1));
    const convert = (ref: Ref, content: string): null | string => {
      const link = parseLinkText(ref.original);
      if (!link || ref.key !== null || ref.isEmbed !== conversion.isEmbed) {
        return null;
      }
      if (conversion.kind === 'to-wiki') {
        return link.isWiki ? null : getWikilink(context, note, ref, link, content);
      }
      if (conversion.kind === 'to-markdown') {
        if (!link.isWiki) {
          return null;
        }
        if (link.path === '') {
          return toMarkdownLink(link, '', ref.displayText);
        }
        const target = resolveRef(app, ref, note.path);
        return target && toMarkdownLink(link, getLinkPath(app, { isWiki: false, sourcePath: note.path, style: 'obsidian', target }), target.basename);
      }
      const target = resolveRef(app, ref, note.path);
      return target && formatLinkText({ ...link, path: getLinkPath(app, { isWiki: link.isWiki, sourcePath: note.path, style: 'relative', target }) });
    };
    const count = await editRefs(app, note, (ref, index, _refs, content) => {
      keptInNote = index === 0 ? 0 : keptInNote;
      const newText = convert(ref, content);
      if (newText === null || newText === ref.original || !headingLines.has(ref.line)) {
        return newText;
      }
      keptInNote++;
      return null;
    });
    keptCount += keptInNote;
    if (count > 0) {
      linkCount += count;
      noteCount++;
    }
  });
  const what = conversion.isEmbed ? 'embeds' : 'links';
  const result = linkCount === 0 ? `No ${what} had to be changed.` : `Changed ${what}: ${String(linkCount)} in ${String(noteCount)} notes.`;
  new Notice(keptCount === 0 ? result : `${result}\nLeft as they are, because they are in headings that other links lead to: ${String(keptCount)}`);
}

/** The headings that links lead to. Obsidian finds a heading by its text, where the path of a Markdown link counts too, so a converted link would break them. */
function getLinkedHeadings(app: App): Set<string> {
  return new Set(app.vault.getMarkdownFiles().flatMap((note) => getRefs(app.metadataCache.getFileCache(note)))
    .flatMap((ref) => decodePath(parseLinkText(ref.original)?.subpath ?? '').split('#').map(getLetters)).filter((heading) => heading !== ''));
}

function getLetters(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function getWikilink(context: Context, note: TFile, ref: Ref, link: LinkText, content: string): null | string {
  const { app } = context;
  // `[[1](a.pdf)]` would become `[[[a.pdf|1]]]`, which Obsidian reads as a link to `[a.pdf`.
  if (ref.range && content.charAt(ref.range.start - 1) === '[') {
    return null;
  }
  if (link.path === '') {
    return link.subpath === '' ? null : toWikilink(link, '', '', isInTable(app, ref, note, content));
  }
  const target = resolveRef(app, ref, note.path);
  if (!target) {
    return null;
  }
  const path = getLinkPath(app, { isWiki: true, sourcePath: note.path, style: 'obsidian', target });
  // Links that Obsidian would take for ones to a namesake stay as they are.
  return app.metadataCache.getFirstLinkpathDest(path, note.path) === target ? toWikilink(link, path, path, isInTable(app, ref, note, content)) : null;
}
