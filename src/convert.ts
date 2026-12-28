import type { TFile } from 'obsidian';

import { Notice } from 'obsidian';

import type { Context } from './context.ts';

import { formatLinkText, parseLinkText, toMarkdownLink } from './link-text.ts';
import { editRefs, getLinkPath, resolveRef } from './links.ts';

export interface Conversion {
  readonly isEmbed: boolean;
  readonly kind: 'to-markdown' | 'to-relative';
}

const TITLES: Record<Conversion['kind'], string> = {
  'to-markdown': 'Replacing wikilinks:',
  'to-relative': 'Converting paths:'
};

/** Rewrites links, or embeds, in the given notes. Links in properties stay, because Obsidian reads only wikilinks there. */
export async function convertLinks(context: Context, notes: readonly TFile[], conversion: Conversion): Promise<void> {
  const { app, settings } = context;
  let linkCount = 0;
  let noteCount = 0;
  await context.forEach(TITLES[conversion.kind], notes, async (note) => {
    // The links inside a drawing belong to the plugin that made it.
    if (note.extension !== 'md' || settings.isIgnored(note.path) || !settings.isNote(note.path)) {
      return;
    }
    const count = await editRefs(app, note, (ref) => {
      const link = parseLinkText(ref.original);
      if (!link || ref.key !== null || ref.isEmbed !== conversion.isEmbed) {
        return null;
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
    });
    if (count > 0) {
      linkCount += count;
      noteCount++;
    }
  });
  const what = conversion.isEmbed ? 'embeds' : 'links';
  new Notice(linkCount === 0 ? `No ${what} had to be changed.` : `Changed ${what}: ${String(linkCount)} in ${String(noteCount)} notes.`);
}
