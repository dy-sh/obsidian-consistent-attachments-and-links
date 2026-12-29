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
      'del/n.md': '![](assets/html.png) ![](assets/cover.png) ![](assets/base.png) ![](assets/block.png) ![](assets/own.png) ![](assets/same.png)\n\n<img src="assets/own.png">',
      'del/assets/html.png': 'x',
      'del/assets/cover.png': 'x',
      'property.md': '---\ncover: del/assets/cover.png\n---\nx',
      'del/assets/base.png': 'x',
      'del/assets/block.png': 'x',
      'del/assets/own.png': 'x',
      'del/assets/same.png': 'x',
      'move/n.md': '![](assets/moved.png) ![](assets/kept%20one.png)',
      'move/assets/moved.png': 'x',
      'move/assets/kept one.png': 'x',
      'other/same.png': 'another file with this name',
      'uses.md': '<img src="del/assets/html.png" width="50"> <img src="move/assets/kept%20one.png"> <img src="other/same.png"> <img src="loose/l.png">\n\n```base\nfilters: file.hasLink("del/assets/block.png")\n```\n',
      'uses.base': 'filters:\n  and:\n    - file.hasLink("del/assets/base.png")\nviews:\n  - type: table\n    name: Table\n',
      'collect/n.md': '![](../loose/l.png) ![](../loose/free.png)',
      'loose/l.png': 'x',
      'loose/free.png': 'x'
    },
    pluginData: { shouldDeleteAttachmentsWithNote: true, shouldMoveAttachmentsWithNote: true }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

describe('attachments used in HTML, bases and plain properties', () => {
  it('stay when a note that also uses them is deleted', async () => {
    await harness.run('await app.fileManager.trashFile(app.vault.getFileByPath("del/n.md"))');
    await h.wait(DELETION_TIME);
    expect(await h.list('del')).toEqual(['del/assets/base.png', 'del/assets/block.png', 'del/assets/cover.png', 'del/assets/html.png']);
  });

  it('stay when a note that also uses them is moved, and its link is updated', async () => {
    await h.move('move/n.md', 'moved/n.md');
    expect([...await h.list('move'), ...await h.list('moved')]).toEqual(['move/assets/kept one.png', 'moved/assets/moved.png', 'moved/n.md']);
    expect(await h.read('moved/n.md')).toBe('![](assets/moved.png) ![](../move/assets/kept%20one.png)');
  });

  it('are not collected', async () => {
    await h.command('collect-attachments-entire-vault', ['Collect']);
    expect([...await h.list('collect'), ...await h.list('loose')]).toEqual(['collect/assets/free.png', 'collect/n.md', 'loose/l.png']);
  });

  it('are not moved by hand either', async () => {
    await h.open('loose/l.png');
    await h.command('move-attachment-to-proper-folder');
    expect(await h.list('loose')).toEqual(['loose/l.png']);
  });

  it('are free again when the text that names them is gone', async () => {
    await harness.run('await app.vault.modify(app.vault.getFileByPath("uses.md"), "x")');
    await h.wait(700);
    await h.command('collect-attachments-entire-vault', ['Collect']);
    expect(await h.list('loose')).toEqual([]);
  });
});
