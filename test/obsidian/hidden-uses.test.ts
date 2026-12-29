import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

const DELETION_TIME = 2500;

let harness: ObsidianHarness;
let h: Helpers;

beforeAll(async () => {
  harness = await ObsidianHarness.start({
    appConfig: { alwaysUpdateLinks: true, attachmentFolderPath: './assets', newLinkFormat: 'relative', trashOption: 'local', useMarkdownLinks: true },
    files: {
      'del/n.md': '![](assets/embed.png) ![](assets/i.png) ![](assets/s%20%231.png) ![](assets/group.png) ![](assets/own.png) ![[board.base]] ![[d.excalidraw]]',
      'del/m.md': '![](assets/i.png) ![](assets/s%20%231.png)',
      'del/p.md': '---\nbanner: "![[embed.png]]"\n---\n```gallery\n[[d.excalidraw]]\n```',
      'del/assets/embed.png': 'x',
      'del/assets/i.png': 'near',
      'assets/i.png': 'root',
      'del/assets/s #1.png': 'x',
      'del/assets/group.png': 'x',
      'del/assets/own.png': 'x',
      'del/assets/d.excalidraw.md': 'x',
      'del/board.base': 'views:\n  - type: table\n    name: T\n',
      'g.canvas': '{"nodes":[{"id":"1","type":"group","background":"del/assets/group.png","x":0,"y":0,"width":9,"height":9}],"edges":[]}',
      'out/n.md': '[d](assets/e.excalidraw.md)',
      'out/assets/e.excalidraw.md': 'x',
      'fix/n.md': '---\na: \'[[Bobs note]]\'\n---\n[[Lost thing]]\n\n[[Lost thing]]\n\n> | a |\n> | --- |\n> | [[Nick]] |\n',
      'fix/t/lost-thing.md': 'x',
      'fix/t/Bob\'s.md': '---\naliases: [Bobs note, Nick]\n---\nx'
    },
    pluginData: { shouldDeleteAttachmentsWithNote: true, shouldMoveAttachmentsWithNote: true }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

describe('uses that are easy to miss', () => {
  it('protect attachments when a note is deleted', async () => {
    await harness.run('await app.fileManager.trashFile(app.vault.getFileByPath("del/n.md"))');
    await h.wait(DELETION_TIME);
    expect(await h.list('del')).toEqual([
      'del/assets/d.excalidraw.md', 'del/assets/embed.png', 'del/assets/group.png', 'del/assets/i.png', 'del/assets/s #1.png', 'del/board.base', 'del/m.md', 'del/p.md'
    ]);
  });

  it('get their links updated when the attachment moves', async () => {
    await h.move('del/assets/i.png', 'del/pictures/i.png');
    expect(await h.read('del/m.md')).toBe('![](pictures/i.png) ![](assets/s%20%231.png)');
  });

  it('protect a drawing when its note is moved outside Obsidian', async () => {
    await harness.run(`await app.vault.adapter.mkdir('out/deep'); await app.vault.adapter.rename('out/n.md', 'out/deep/n.md');`);
    await h.wait(DELETION_TIME + 1000);
    expect(await h.list('out')).toEqual(['out/assets/e.excalidraw.md', 'out/deep/n.md']);
  });

  it('are fixed one by one, without breaking properties and tables', async () => {
    await harness.run(`
      app.commands.executeCommandById('consistent-attachments-and-links:fix-broken-links');
      let rows = [];
      for (let i = 0; i < 80 && rows.length === 0; i++) { await new Promise((r) => setTimeout(r, 100)); rows = [...document.querySelectorAll('.modal .setting-item')].filter((row) => row.querySelector('select')); }
      const lost = rows.filter((row) => row.querySelector('.setting-item-name').textContent === '[[Lost thing]]');
      if (lost.length !== 2) throw new Error('Rows: ' + lost.length);
      { const select = lost[1].querySelector('select'); select.value = ''; select.dispatchEvent(new Event('change')); }
      [...document.querySelectorAll('.modal button')].find((el) => el.textContent === 'Fix the chosen links').click();
      await app.plugins.plugins['consistent-attachments-and-links'].context.enqueue(async () => {});`);
    expect(await h.read('fix/n.md')).toBe('---\na: \'[[t/Bob\'\'s]]\'\n---\n[[t/lost-thing]]\n\n[[Lost thing]]\n\n> | a |\n> | --- |\n> | [[t/Bob\'s]] |\n');
  });
});
