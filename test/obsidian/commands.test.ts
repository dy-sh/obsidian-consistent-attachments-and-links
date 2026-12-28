import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

let harness: ObsidianHarness;
let h: Helpers;

beforeAll(async () => {
  harness = await ObsidianHarness.start({
    appConfig: { alwaysUpdateLinks: false, attachmentFolderPath: './assets', newLinkFormat: 'shortest', useMarkdownLinks: false },
    files: {
      'collect/n.md': '![](../loose/i.png) ![[j.png|50]] [d](../loose/d.excalidraw.md)',
      'loose/i.png': 'i',
      'loose/j.png': 'j',
      'loose/target.png': 't',
      'loose/d.excalidraw.md': '![](target.png) [[target.png]]',
      'shared/a/n.md': '![](../s.png)',
      'shared/b/n.md': '![](../s.png)',
      'shared/s.png': 's',
      'mix/n.md': '![](../locked/l.png) ![](../src/a_unit/1.png)',
      'locked/l.png': 'l',
      'src/a_unit/1.png': '1',
      'src/a_unit/2.png': '2',
      'shares/n.md': '![](../common/c.png)',
      'common/c.png': 'c',
      // The same letter as one character and as two.
      'twins/\u00E9.md': 'x',
      'twins/e\u0301.md': 'y',
      'trio/n.md': 'x',
      'trio/z.png': 'z',
      'trio/1/n.md': '![](../z.png)',
      'trio/2/n.md': '![](../z.png)',
      'single/n.md': '![](../one/only.png)',
      'one/only.png': 'o',
      'unit/n.md': '[p](../web/page_files/x.html)',
      'web/page_files/x.html': 'x',
      'web/page_files/y.css': 'y',
      'conv/n.md': '[[conv/t|T]] [[conv/t#A b]] ![[loose/target.png|10]] [[nowhere]] `[[conv/t]]`\n\n| a |\n|--|\n| [[conv/t\\|c]] |\n',
      'conv/t.md': '# A b',
      'rep/n.md': '[ok](t.md#H) [bad](t.md#No) [gone](x.md) [[t]] ![](../loose/target.png) [v](b.base#View) [w](b.base#Nope) [p](p.pdf#page=2)',
      'rep/t.md': '# H',
      'rep/b.base': 'views:\n  - type: table\n    name: View\n',
      'rep/p.pdf': 'x',
      'broken/n.md': '---\nr: "[[Lost Note]]"\n---\n[a](old/lost-note.md) [[Lost Note|x]] [[lost_notes-2]] [[twice-again]] [[never]]',
      'elsewhere/lost note.md': 'x',
      'elsewhere/lost notes 2.md': 'x',
      'elsewhere/1/twice again.md': 'x',
      'elsewhere/2/twice again.md': 'x',
      'names/a#b.md': 'x',
      'names/n.md': '[l](a%23b.md)'
    },
    pluginData: { attachmentUnitFolderPaths: ['*_files'], sharedAttachmentPaths: ['common'] }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

describe('commands', () => {
  it('collects attachments, and leaves the links inside a drawing to its plugin', async () => {
    await h.open('collect/n.md');
    await h.command('collect-attachments-in-file');
    expect(await h.list('collect')).toEqual(['collect/assets/d.excalidraw.md', 'collect/assets/i.png', 'collect/assets/j.png', 'collect/n.md']);
    expect(await h.read('collect/n.md')).toBe('![](assets/i.png) ![[j.png|50]] [d](assets/d.excalidraw.md)');
    expect(await harness.run('return app.metadataCache.unresolvedLinks["collect/n.md"]')).toEqual({});
  });

  it('collecting twice changes nothing', async () => {
    await h.command('collect-attachments-in-file');
    expect(await h.list('collect')).toHaveLength(4);
  });

  it('moves a whole unit folder', async () => {
    await h.open('unit/n.md');
    await h.command('collect-attachments-in-file');
    expect(await h.list('unit')).toEqual(['unit/assets/page_files/x.html', 'unit/assets/page_files/y.css', 'unit/n.md']);
    expect(await h.read('unit/n.md')).toBe('[p](assets/page_files/x.html)');
  });

  it('skips a shared attachment while collecting, or copies it', async () => {
    await h.open('shared/a/n.md');
    await h.command('collect-attachments-in-file');
    expect(await h.list('shared')).toHaveLength(3);
    await h.set({ collectAttachmentUsedByMultipleNotesMode: 'Prompt' });
    await h.command('collect-attachments-in-file', ['Copy']);
    expect(await h.read('shared/a/n.md')).toBe('![](assets/s.png)');
    expect(await h.read('shared/b/n.md')).toBe('![](../s.png)');
    expect(await h.exists('shared/s.png')).toBe(true);
  });

  it('copies for every note but the last, which gets the original', async () => {
    await h.set({ collectAttachmentUsedByMultipleNotesMode: 'Copy' });
    await h.open('trio/1/n.md');
    await h.command('collect-attachments-in-current-folder', ['Collect']);
    await h.open('trio/n.md');
    await h.command('collect-attachments-in-current-folder', ['Collect']);
    expect(await h.list('trio')).toEqual(['trio/1/assets/z.png', 'trio/1/n.md', 'trio/2/assets/z.png', 'trio/2/n.md', 'trio/n.md']);
  });

  it('moves an attachment used by one note to its proper folder', async () => {
    await h.open('one/only.png');
    await h.command('move-attachment-to-proper-folder');
    expect(await h.read('single/n.md')).toBe('![](assets/only.png)');
    expect(await h.exists('one')).toBe(false);
  });

  it('converts links and embeds', async () => {
    await h.open('conv/n.md');
    await h.command('replace-all-wikilinks-with-markdown-links-current-note');
    expect(await h.read('conv/n.md')).toBe('[T](conv/t.md) [t](conv/t.md#A%20b) ![[loose/target.png|10]] [[nowhere]] `[[conv/t]]`\n\n| a |\n|--|\n| [c](conv/t.md) |\n');
    await h.command('replace-all-wiki-embeds-with-markdown-embeds-current-note');
    await h.command('convert-all-embed-paths-to-relative-current-note');
    await h.command('convert-all-link-paths-to-relative-current-note');
    expect(await h.read('conv/n.md')).toBe('[T](t.md) [t](t.md#A%20b) ![10](../loose/target.png) [[nowhere]] `[[conv/t]]`\n\n| a |\n|--|\n| [c](t.md) |\n');
  });

  it('never touches an excluded attachment, and moves a unit named by a folder glob', async () => {
    await h.set({ attachmentUnitFolderPaths: ['*_unit/'], excludePaths: ['LOCKED'] });
    await h.open('mix/n.md');
    await h.command('collect-attachments-in-file');
    expect(await h.list('mix')).toEqual(['mix/assets/a_unit/1.png', 'mix/assets/a_unit/2.png', 'mix/n.md']);
    expect(await h.exists('locked/l.png')).toBe(true);
    await h.set({ attachmentUnitFolderPaths: ['*_files'], excludePaths: [] });
  });

  it('reports what is wrong, and nothing else', async () => {
    await h.command('check-consistency');
    const report = await h.read('consistency-report.md');
    const section = (title: string): string => new RegExp(`# ${title}[\\s\\S]*?(?=\\n# |$)`).exec(report)?.[0] ?? '';
    expect(section('Bad links')).toContain('`[bad](t.md#No)` (no such heading');
    expect(section('Bad links')).toContain('`[gone](x.md)` (file not found)');
    expect(section('Bad links')).toContain('`[w](b.base#Nope)`');
    expect(section('Bad links')).not.toMatch(/\[ok\]|\[v\]|\[p\]\(p/);
    expect(section('Wiki links')).toContain('`[[t]]`');
    expect(section('Misplaced attachments')).toContain('`loose/target.png` belongs in `rep/assets`');
    expect(section('Incompatible names')).toContain('`a#b.md` (would become `a-b.md`)');
    expect(section('Incompatible names')).toContain('2 files on disk have this name');
    expect(section('Misplaced attachments')).not.toContain('common/c.png');
    expect(await harness.run('return Object.values(app.metadataCache.resolvedLinks["consistency-report.md"]).length > 0')).toBe(true);
  });

  it('fixes broken links that have one candidate, and leaves the others', async () => {
    await h.command('fix-broken-links', ['Fix the chosen links']);
    expect(await h.read('broken/n.md')).toBe('---\nr: "[[Lost Note]]"\n---\n[a](../elsewhere/lost%20note.md) [[Lost Note|x]] [[lost notes 2]] [[twice-again]] [[never]]');
  });

  it('renames files whose names do not work everywhere', async () => {
    await h.command('fix-incompatible-paths', ['Rename']);
    expect(await h.list('names')).toEqual(['names/a-b.md', 'names/n.md']);
    expect(await h.read('names/n.md')).toBe('[l](a-b.md)');
  });

  it('deletes empty folders, but never looks into hidden ones', async () => {
    for (const folder of ['empty/in/deep', '.git/refs/tags', 'hidden']) {
      mkdirSync(join(harness.vaultPath, folder), { recursive: true });
    }
    writeFileSync(join(harness.vaultPath, 'hidden/.keep'), '');
    await h.wait(1500);
    await h.command('delete-empty-folders');
    expect(await Promise.all(['empty', '.git/refs/tags', 'hidden/.keep'].map((path) => h.exists(path)))).toEqual([false, true, true]);
  });

  it('reorganizes the vault from start to end', async () => {
    await h.set({ collectAttachmentUsedByMultipleNotesMode: 'Move' });
    await h.command('reorganize-vault', ['Reorganize']);
    expect(await harness.run('return app.vault.getMarkdownFiles().length')).toBeGreaterThan(5);
    expect(await h.read('collect/n.md')).toBe('![](assets/i.png) ![50](assets/j.png) [d](assets/d.excalidraw.md)');
    expect(await h.read('collect/assets/d.excalidraw.md')).toContain('[[target.png]]');
    expect(await h.exists('web')).toBe(false);
  });
});
