import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

const MANY = Array.from({ length: 12 }, (_, index) => index);

let harness: ObsidianHarness;
let h: Helpers;

beforeAll(async () => {
  harness = await ObsidianHarness.start({
    appConfig: { alwaysUpdateLinks: false, attachmentFolderPath: './assets', newLinkFormat: 'relative', useMarkdownLinks: true },
    files: {
      ...Object.fromEntries(MANY.flatMap((index) => [
        [`M/m${String(index)}.md`, `${'text '.repeat(index)}![](assets/m${String(index)}.png) ${MANY.map((other) => `[m${String(other)}](m${String(other)}.md)`).join(' ')} end`],
        [`M/assets/m${String(index)}.png`, String(index)]
      ])),
      '1/n.md': '---\nrel: "[[t]]"\n---\n![](assets/i.png) [t](t.md) [out](../1o.md)\n\n| a |\n|--|\n| [[t\\|z]] |\n',
      '1/assets/i.png': 'one',
      '1/t.md': 'x',
      '1o.md': '[n](1/n.md) [[1/n|n]] [[1/n|other]] ![[1/n#H]]',
      '1c.canvas': JSON.stringify({ edges: [], nodes: [{ file: '1/n.md', height: 1, id: '1', type: 'file', width: 1, x: 0, y: 0 }] }),
      '2/a.md': '![](assets/s.png)',
      '2/b.md': '![](assets/s.png)',
      '2/assets/s.png': 'shared',
      '3/n.md': '![](assets/i.png)',
      '3/assets/i.png': 'mine',
      '3new/assets/i.png': 'theirs',
      '4/n.md': '![](assets/i.png)',
      '4/assets/i.png': 'same',
      '4new/assets/i.png': 'same',
      '5/n.md': '![](assets/i.png)',
      '5/assets/i.png': 'x',
      '6/n.md': '![](assets/i.png)',
      '6/assets/i.png': 'x',
      '6o.md': '[n](6/n.md)',
      '7/deep/n.md': '![](assets/i.png) [x](../../7o.md)',
      '7/deep/assets/i.png': 'x',
      '7o.md': '[n](7/deep/n.md)',
      'A/a.md': '![](assets/a.png) [b](b.md) ![](assets/ab.png)',
      'A/b.md': '![](assets/b.png) [a](a.md) ![](assets/ab.png)',
      'A/assets/a.png': 'a',
      'A/assets/ab.png': 'ab',
      'A/assets/b.png': 'b',
      'Ao.md': '[a](A/a.md) [b](A/b.md)',
      'B/alone.md': 'x',
      '8/n.md': '![](pic.png)',
      '8/pic.png': 'x',
      '9/n.md': '![](assets/i.png)',
      '9/assets/i.png': 'x'
    },
    pluginData: { excludePaths: ['5'], shouldMoveAttachmentsWithNote: true }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

describe('moving notes', () => {
  it('moves attachments, updates every link without asking, and deletes the folders left empty', async () => {
    await h.move('1/n.md', '1new/sub/m.md');
    expect(await h.list('1')).toEqual(['1/t.md']);
    expect(await h.list('1new')).toEqual(['1new/sub/assets/i.png', '1new/sub/m.md']);
    expect(await h.read('1new/sub/m.md')).toBe('---\nrel: "[[../../1/t]]"\n---\n![](assets/i.png) [t](../../1/t.md) [out](../../1o.md)\n\n| a |\n|--|\n| [[../../1/t\\|z]] |\n');
    expect(await h.read('1o.md')).toBe('[m](1new/sub/m.md) [[1new/sub/m|m]] [[1new/sub/m|other]] ![[1new/sub/m#H]]');
    expect(await h.read('1c.canvas')).toContain('"file":"1new/sub/m.md"');
    expect(await harness.run('return document.querySelectorAll(".modal").length')).toBe(0);
  });

  it('leaves an attachment that another note uses', async () => {
    await h.move('2/a.md', '2new/a.md');
    expect(await h.read('2new/a.md')).toBe('![](../2/assets/s.png)');
    expect(await h.read('2/b.md')).toBe('![](assets/s.png)');
    expect(await h.list('2')).toEqual(['2/assets/s.png', '2/b.md']);
  });

  it('never replaces another file with the same name', async () => {
    await h.set({ shouldDeleteExistingFilesWhenMovingNote: true });
    await h.move('3/n.md', '3new/n.md');
    expect(await h.read('3new/n.md')).toBe('![](assets/i%201.png)');
    expect([await h.read('3new/assets/i.png'), await h.read('3new/assets/i 1.png')]).toEqual(['theirs', 'mine']);
  });

  it('uses an identical file that is already there', async () => {
    await h.set({ shouldDeleteExistingFilesWhenMovingNote: true });
    await h.move('4/n.md', '4new/n.md');
    expect(await h.read('4new/n.md')).toBe('![](assets/i.png)');
    expect(await h.list('4new')).toEqual(['4new/assets/i.png', '4new/n.md']);
    expect(await h.list('4')).toEqual([]);
  });

  it('moves a folder with everything in it', async () => {
    await h.move('7/deep', '7new');
    expect(await h.read('7new/n.md')).toBe('![](assets/i.png) [x](../7o.md)');
    expect(await h.read('7o.md')).toBe('[n](7new/n.md)');
  });

  it('keeps the folder of a moved note that had no attachments', async () => {
    await h.move('B/alone.md', 'Bn/alone.md');
    expect(await h.exists('B')).toBe(true);
  });

  it('moves an attachment that lies next to the note', async () => {
    await h.move('8/n.md', '8new/n.md');
    expect(await h.list('8new')).toEqual(['8new/n.md', '8new/pic.png']);
    expect(await h.read('8new/n.md')).toBe('![](pic.png)');
  });

  it('handles several notes that are moved at once', async () => {
    await harness.run(`await app.vault.createFolder('An');
      await Promise.all(['a', 'b'].map((n) => app.fileManager.renameFile(app.vault.getFileByPath('A/' + n + '.md'), 'An/' + n + '.md')));`);
    await h.wait(2000);
    expect(await h.list('An')).toEqual(['An/a.md', 'An/assets/a.png', 'An/assets/b.png', 'An/b.md']);
    expect(await h.read('An/a.md')).toBe('![](assets/a.png) [b](b.md) ![](../A/assets/ab.png)');
    expect(await h.read('An/b.md')).toBe('![](assets/b.png) [a](a.md) ![](../A/assets/ab.png)');
    expect(await h.read('Ao.md')).toBe('[a](An/a.md) [b](An/b.md)');
  });

  it('keeps every note intact when many linked notes move at once, back and forth', async () => {
    const before = await Promise.all(MANY.map((index) => h.read(`M/m${String(index)}.md`)));
    for (const [from, to] of [['M', 'M2/sub'], ['M2/sub', 'M3'], ['M3', 'M']]) {
      await harness.run(`if (!app.vault.getFolderByPath('${String(to)}')) await app.vault.createFolder('${String(to)}');
        await Promise.all(app.vault.getFiles().filter((f) => f.parent.path === '${String(from)}').map((f) => app.fileManager.renameFile(f, '${String(to)}/' + f.name)));`);
    }
    await h.wait(500);
    expect(await Promise.all(MANY.map((index) => h.read(`M/m${String(index)}.md`)))).toEqual(before);
    expect(await h.list('M')).toHaveLength(MANY.length * 2);
    expect([await h.exists('M2'), await h.exists('M3')]).toEqual([false, false]);
  });

  it('does not touch the attachments of an excluded note', async () => {
    // Here Obsidian does its usual work, which includes the question about links.
    await harness.run('app.vault.setConfig("alwaysUpdateLinks", true)');
    await h.move('5/n.md', '5new/n.md');
    await harness.run('app.vault.setConfig("alwaysUpdateLinks", false)');
    expect(await h.list('5')).toEqual(['5/assets/i.png']);
  });

  it('keeps empty folders when told to', async () => {
    await h.set({ emptyFolderBehavior: 'Keep' });
    await h.move('9/n.md', '9new/n.md');
    expect(await h.exists('9/assets')).toBe(true);
    await h.set({ emptyFolderBehavior: 'DeleteWithEmptyParents' });
  });

  it('gives the methods of Obsidian back when it is disabled', async () => {
    await harness.run('await app.plugins.disablePlugin("consistent-attachments-and-links")');
    expect(await harness.run('return app.fileManager.renameFile.name')).not.toBe('renameWithAttachments');
    await harness.run('app.vault.setConfig("alwaysUpdateLinks", true)');
    await h.move('6/n.md', '6new/n.md');
    expect(await h.read('6o.md')).toBe('[n](6new/n.md)');
    expect(await h.list('6')).toEqual(['6/assets/i.png']);
  });
});
