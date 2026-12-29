import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

let harness: ObsidianHarness;
let h: Helpers;

const DELETION_TIME = 2500;

beforeAll(async () => {
  harness = await ObsidianHarness.start({
    appConfig: { alwaysUpdateLinks: true, attachmentFolderPath: './assets', newLinkFormat: 'shortest', trashOption: 'local', useMarkdownLinks: false },
    files: {
      '1/n.md': '![[own1.png]] ![[both1.png]] ![[canvas1.png]]',
      '1/other.md': '![[both1.png]]',
      '1/assets/own1.png': 'x',
      '1/assets/both1.png': 'x',
      '1/assets/canvas1.png': 'x',
      '1/c.canvas': JSON.stringify({ edges: [], nodes: [{ file: '1/assets/canvas1.png', height: 1, id: '1', type: 'file', width: 1, x: 0, y: 0 }] }),
      '2/n.md': '![[own2.png]]',
      '2/assets/own2.png': 'x',
      '3/n.md': '![[own3.png]]',
      '3/assets/own3.png': 'x',
      'away/n.md': '![](../store/away.png)',
      'away/n2.md': '![](../store/away2.png)',
      'store/away.png': 'x',
      'store/away2.png': 'x',
      'sync/n.md': 'x',
      'home/assets/image.png': 'other',
      '4/n.md': 'x',
      '4x/late.png': 'x',
      '5/a.png': 'one',
      '5/n.md': '![[5/a.png]]',
      '7/n.md': '![](assets/own7.png)',
      '7/assets/own7.png': 'x',
      '8/from.md': '![[own8.png]]',
      '8/to.md': 'x',
      '8/assets/own8.png': 'x',
      '9/n.md': '![[own9.png]] ![[logo9.png]]',
      '9/assets/own9.png': 'x',
      '9/assets/logos/logo9.png': 'x',
      '6/x/same.png': 'x',
      '6/y/n.md': '![[same.png]]'
    },
    pluginData: { shouldDeleteAttachmentsWithNote: true }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

describe('events', () => {
  it('deletes only the attachments that nothing else uses', async () => {
    await harness.run('await app.fileManager.trashFile(app.vault.getFileByPath("1/n.md"))');
    await h.wait(DELETION_TIME);
    expect(await h.list('1')).toEqual(['1/assets/both1.png', '1/assets/canvas1.png', '1/c.canvas', '1/other.md']);
    expect(await h.exists('.trash/1/assets/own1.png') || await h.exists('.trash/own1.png')).toBe(true);
  });

  it('keeps attachments when the note is only hidden from the index', async () => {
    await harness.run('const f = app.vault.getFileByPath("2/n.md"); app.metadataCache.trigger("deleted", f, app.metadataCache.getFileCache(f));');
    await h.wait(DELETION_TIME);
    expect(await h.exists('2/assets/own2.png')).toBe(true);
  });

  it('keeps attachments when the note is replaced right away', async () => {
    await harness.run('const a = app.vault.adapter; const t = await a.read("3/n.md"); await a.remove("3/n.md"); await new Promise((r) => setTimeout(r, 300)); await a.write("3/n.md", t);');
    await h.wait(DELETION_TIME);
    expect(await h.list('3')).toEqual(['3/assets/own3.png', '3/n.md']);
  });

  it('collects automatically after an edit, once', async () => {
    await h.set({ shouldCollectAttachmentsAutomatically: true });
    await h.open('4/n.md');
    await harness.run(`document.dispatchEvent(new KeyboardEvent('keydown')); await app.vault.modify(app.vault.getFileByPath("4/n.md"), "![[4x/late.png]]")`);
    await h.wait(4000);
    expect(await h.list('4')).toEqual(['4/assets/late.png', '4/n.md']);
    expect(await harness.run('return app.metadataCache.resolvedLinks["4/n.md"]')).toEqual({ '4/assets/late.png': 1 });
    await h.set({ shouldCollectAttachmentsAutomatically: false });
  });

  it('does not collect what a sync writes, or a namesake of a file that has not arrived', async () => {
    await h.set({ shouldCollectAttachmentsAutomatically: true });
    writeFileSync(join(harness.vaultPath, 'sync/n.md'), '![](../home/assets/image.png)');
    await h.wait(4000);
    expect(await h.list('home')).toEqual(['home/assets/image.png']);
    await h.open('sync/n.md');
    await harness.run(`document.dispatchEvent(new KeyboardEvent('keydown')); await app.vault.modify(app.vault.getFileByPath("sync/n.md"), "![](assets/image.png)")`);
    await h.wait(4000);
    expect(await h.list('home')).toEqual(['home/assets/image.png']);
    await h.set({ shouldCollectAttachmentsAutomatically: false });
  });

  it('keeps the attachments of a note that a sync deleted', async () => {
    rmSync(join(harness.vaultPath, 'away/n.md'));
    await harness.run('await app.vault.delete(app.vault.getFileByPath("away/n2.md"))');
    await h.wait(DELETION_TIME + 1000);
    expect(await h.list('away')).toEqual([]);
    expect(await h.list('store')).toEqual(['store/away.png', 'store/away2.png']);
  });

  it('deletes the attachments of the notes in a deleted folder', async () => {
    await harness.run(`await app.vault.createFolder('gone'); await app.vault.create('gone/n.md', '![](../store/away.png)'); await new Promise((r) => setTimeout(r, 1000));
      await app.fileManager.trashFile(app.vault.getFolderByPath('gone'));`);
    await h.wait(DELETION_TIME);
    expect(await h.list('store')).toEqual(['store/away2.png']);
  });

  it('renames an attachment used by a full-path wikilink', async () => {
    await h.move('5/a.png', '5/b c.png');
    expect(await harness.run('return app.metadataCache.resolvedLinks["5/n.md"]')).toEqual({ '5/b c.png': 1 });
  });

  it('keeps a link by name on its file when a namesake appears closer', async () => {
    await h.move('6/x/same.png', '6/z/same.png');
    expect(await harness.run('return app.metadataCache.resolvedLinks["6/y/n.md"]')).toEqual({ '6/z/same.png': 1 });
  });

  it('keeps attachments when the note was moved outside Obsidian', async () => {
    mkdirSync(join(harness.vaultPath, '7new'));
    renameSync(join(harness.vaultPath, '7/n.md'), join(harness.vaultPath, '7new/n.md'));
    await h.wait(DELETION_TIME + 1000);
    expect(await h.exists('7new/n.md')).toBe(true);
    expect(await h.exists('7/assets/own7.png')).toBe(true);
  });

  it('keeps the attachments of a note that was merged into another', async ({ skip }) => {
    // Older versions of Obsidian have no such function.
    skip(await harness.run<boolean>('return !app.internalPlugins.getPluginById("note-composer").instance.mergeFile'));
    await harness.run('await app.internalPlugins.getPluginById("note-composer").instance.mergeFile(app.vault.getFileByPath("8/to.md"), app.vault.getFileByPath("8/from.md"))');
    await h.wait(DELETION_TIME + 500);
    expect(await h.list('8')).toEqual(['8/assets/own8.png', '8/to.md']);
  });

  it('never moves or deletes an attachment in a shared folder', async () => {
    await h.set({ sharedAttachmentPaths: ['9/assets/logos'], shouldMoveAttachmentsWithNote: true });
    await h.move('9/n.md', '9new/n.md');
    expect(await h.list('9new')).toEqual(['9new/assets/own9.png', '9new/n.md']);
    await harness.run('await app.fileManager.trashFile(app.vault.getFileByPath("9new/n.md"))');
    await h.wait(DELETION_TIME);
    expect([await h.exists('9new/assets/own9.png'), await h.exists('9/assets/logos/logo9.png')]).toEqual([false, true]);
    await h.set({ shouldMoveAttachmentsWithNote: false });
  });

  it('opens its settings', async () => {
    const count = await harness.run<number>(`app.setting.open(); await new Promise((r) => setTimeout(r, 500)); app.setting.openTabById("consistent-attachments-and-links");
      await new Promise((r) => setTimeout(r, 300)); const n = app.setting.activeTab.containerEl.querySelectorAll('.setting-item').length; app.setting.close(); return n;`);
    expect(count).toBeGreaterThan(18);
  });
});
