import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

let harness: ObsidianHarness;
let h: Helpers;

beforeAll(async () => {
  harness = await ObsidianHarness.start({
    appConfig: { alwaysUpdateLinks: false, attachmentFolderPath: './assets', newLinkFormat: 'relative', useMarkdownLinks: true },
    files: {
      ...Object.fromEntries(['1', '2', '3', '4', '5', '6'].flatMap((name) => [[`${name}/n${name}.md`, '![](assets/i.png)'], [`${name}/assets/i.png`, name], [`to${name}/x.md`, 'x']])),
      '2/m.md': '![](assets/m.png) [n](n2.md)',
      '2/assets/m.png': 'm',
      'to5/assets/i.png': 'theirs',
      'o.md': '[1](1/n1.md) [2](2/n2.md) [3](3/n3.md) [5](5/n5.md)',
      'c.canvas': JSON.stringify({ edges: [], nodes: [{ file: '3/n3.md', height: 1, id: '1', type: 'file', width: 1, x: 0, y: 0 }] })
    },
    pluginData: { shouldMoveAttachmentsWithNote: true }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

/** Obsidian moves files in several ways, and not all of them call `fileManager.renameFile`. */
describe('moving notes in the interface', () => {
  it('moves attachments when the note is moved with the dialog', async () => {
    await h.open('1/n1.md');
    await harness.run(`app.commands.executeCommandById('file-explorer:move-file'); await new Promise((r) => setTimeout(r, 500));
      const input = document.querySelector('.prompt-input'); input.value = 'to1'; input.dispatchEvent(new Event('input')); await new Promise((r) => setTimeout(r, 400));
      [...document.querySelectorAll('.suggestion-item')].find((el) => el.textContent.trim() === 'to1').click();
      for (let i = 0; i < 100 && !app.vault.getFileByPath('to1/n1.md'); i++) await new Promise((r) => setTimeout(r, 100));
      await app.plugins.plugins['consistent-attachments-and-links'].context.enqueue(async () => {}); await new Promise((r) => setTimeout(r, 1000));`);
    expect(await h.list('to1')).toEqual(['to1/assets/i.png', 'to1/n1.md', 'to1/x.md']);
    expect(await h.read('o.md')).toContain('[1](to1/n1.md)');
    expect(await harness.run('return document.querySelectorAll(".modal").length')).toBe(0);
  });

  it('moves the attachments of several notes that are dragged at once', async () => {
    await harness.run(`const view = app.workspace.getLeavesOfType('file-explorer')[0].view; await app.workspace.revealLeaf(view.leaf);
      const files = ['2/n2.md', '2/m.md'].map((path) => app.vault.getFileByPath(path));
      const data = new DataTransfer(); const send = (type, el) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
      view.fileItems['2'].setCollapsed(false); await new Promise((r) => setTimeout(r, 400));
      const source = view.fileItems['2/n2.md'].selfEl; const target = view.fileItems['to2'].selfEl;
      send('dragstart', source); app.dragManager.draggable = { ...app.dragManager.draggable, type: 'files', files, file: undefined };
      send('dragenter', target); send('dragover', target); send('drop', target); send('dragend', source);
      await new Promise((r) => setTimeout(r, 2500));`);
    expect(await h.list('to2')).toEqual(['to2/assets/i.png', 'to2/assets/m.png', 'to2/m.md', 'to2/n2.md', 'to2/x.md']);
    expect(await h.read('to2/m.md')).toBe('![](assets/m.png) [n](n2.md)');
    expect(await h.read('o.md')).toContain('[2](to2/n2.md)');
  });

  it('moves attachments and updates links when another plugin renames through the vault', async () => {
    await harness.run(`await app.vault.rename(app.vault.getFileByPath('3/n3.md'), 'to3/n3.md'); await new Promise((r) => setTimeout(r, 500));`);
    expect(await h.list('to3')).toEqual(['to3/assets/i.png', 'to3/n3.md', 'to3/x.md']);
    expect(await h.read('o.md')).toContain('[3](to3/n3.md)');
    expect(await h.read('c.canvas')).toContain('"file":"to3/n3.md"');
  });

  it('joins a rename that starts inside another one', async () => {
    await harness.run(`await app.fileManager.runAsyncLinkUpdate(async () => { await app.fileManager.renameFile(app.vault.getFileByPath('4/n4.md'), 'to4/n4.md'); });
      await new Promise((r) => setTimeout(r, 1000));`);
    expect(await h.list('to4')).toEqual(['to4/assets/i.png', 'to4/n4.md', 'to4/x.md']);
  });

  it('keeps the links to the attachments right when updating links is off', async () => {
    await h.set({ shouldUpdateLinks: false });
    await harness.run(`await app.vault.rename(app.vault.getFileByPath('5/n5.md'), 'to5/n5.md'); await new Promise((r) => setTimeout(r, 500));`);
    expect(await h.read('to5/n5.md')).toBe('![](assets/i%201.png)');
    expect([await h.read('to5/assets/i.png'), await h.read('to5/assets/i 1.png')]).toEqual(['theirs', '5']);
    expect(await h.read('o.md')).toContain('[5](5/n5.md)');
    await h.set({ shouldUpdateLinks: true });
  });

  it('collects once when the attachment folder has a new name every time', async () => {
    await harness.run(`const add = app.plugins.enabledPlugins; add.add('obsidian-custom-attachment-location'); window.asked = 0;
      app.fileManager.getAvailablePathForAttachment = async (name) => 'time/' + (++window.asked) + '/' + name;`);
    await h.set({ shouldCollectAttachmentsAutomatically: true });
    await h.open('6/n6.md');
    await harness.run(`document.dispatchEvent(new KeyboardEvent('keydown')); await app.vault.modify(app.vault.getFileByPath('6/n6.md'), '![](assets/i.png) edited')`);
    await h.wait(7000);
    expect(await harness.run<number>('return window.asked')).toBeLessThan(4);
    expect((await h.list('time')).length).toBe(1);
  });
});
