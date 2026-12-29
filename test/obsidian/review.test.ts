import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

const LONG_NAME = 'я'.repeat(140);

let harness: ObsidianHarness;
let h: Helpers;

beforeAll(async () => {
  harness = await ObsidianHarness.start({
    appConfig: { alwaysUpdateLinks: true, attachmentFolderPath: './assets', newLinkFormat: 'relative', trashOption: 'local', useMarkdownLinks: true },
    files: {
      'plan/n.md': '![](../loose/yes.png) ![](../loose/no.png)',
      'loose/yes.png': 'x',
      'loose/no.png': 'x',
      'ask/1.md': '![](assets/1.png) ![](assets/keep.png)',
      'ask/2.md': '![](assets/2.png)',
      'ask/3.md': '![](assets/3.png)',
      'ask/assets/1.png': 'x',
      'ask/assets/2.png': 'x',
      'ask/assets/3.png': 'x',
      'ask/assets/keep.png': 'x',
      'unused/free.png': 'x',
      'unused/other.pdf': 'x',
      'unused/canvas.png': 'x',
      'unused/html.png': 'x',
      'unused/code.png': 'x',
      'unused/property.png': 'x',
      'unused/broken.png': 'x',
      'unused/link.png': 'x',
      'common/shared.png': 'x',
      'uses.md': '---\ncover: unused/property.png\n---\n<img src="unused/html.png"> [b](gone/broken.png) [l](unused/link.png)\n\n```leaflet\nimage: [[code.png]]\n```\n',
      'c.canvas': '{"nodes":[{"id":"1","type":"file","file":"unused/canvas.png","x":0,"y":0,"width":9,"height":9}],"edges":[]}',
      'alias/target.md': '---\naliases: [Second Name]\n---\n# Big Title',
      'alias/n.md': '[[Second Name]] [[Big Title]] [m](Second%20Name.md)\n\n| a |\n| --- |\n| [[Second Name]] |\n',
      [`long/${LONG_NAME}.md`]: 'x',
      'long/n.md': `[l](${LONG_NAME}.md)`
    },
    pluginData: { sharedAttachmentPaths: ['common'], shouldDeleteAttachmentsWithNote: true }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

/** Waits for the window with a list, returns the names in it, clicks the toggles of some, and presses a button. */
async function answerList(toggled: readonly string[], button: string): Promise<{ off: string[]; on: string[] }> {
  return await harness.run(`
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let modal;
    for (let i = 0; i < 80 && !modal; i++) { await wait(100); modal = document.querySelector('.modal .checkbox-container')?.closest('.modal'); }
    if (!modal) throw new Error('No window with a list');
    const rows = [...modal.querySelectorAll('.setting-item')].filter((row) => row.querySelector('.checkbox-container'));
    const getName = (row) => row.querySelector('.setting-item-name').textContent;
    const isOn = (row) => row.querySelector('.checkbox-container').classList.contains('is-enabled');
    const result = { off: rows.filter((row) => !isOn(row)).map(getName).sort(), on: rows.filter(isOn).map(getName).sort() };
    for (const row of rows) if (${JSON.stringify(toggled)}.includes(getName(row))) row.querySelector('.checkbox-container').click();
    [...modal.querySelectorAll('button')].find((el) => el.textContent === ${JSON.stringify(button)}).click();
    await app.plugins.plugins['consistent-attachments-and-links'].context.enqueue(async () => {});
    await wait(700);
    return result;`);
}

async function start(id: string): Promise<void> {
  await harness.run(`app.commands.executeCommandById('consistent-attachments-and-links:${id}')`);
}

describe('windows that show what will happen', () => {
  it('collects only what is left selected, and nothing after Cancel', async () => {
    await start('collect-attachments-entire-vault');
    expect((await answerList([], 'Cancel')).on).toEqual(expect.arrayContaining(['loose/no.png', 'loose/yes.png']));
    expect(await h.list('loose')).toEqual(['loose/no.png', 'loose/yes.png']);

    await h.open('plan/n.md');
    await start('collect-attachments-in-current-folder');
    expect(await answerList(['loose/no.png'], 'Collect')).toEqual({ off: [], on: ['loose/no.png', 'loose/yes.png'] });
    expect([...await h.list('loose'), ...await h.list('plan')]).toEqual(['loose/no.png', 'plan/assets/yes.png', 'plan/n.md']);
    expect(await h.read('plan/n.md')).toBe('![](assets/yes.png) ![](../loose/no.png)');
  });

  it('asks once about the attachments of several deleted notes', async () => {
    await h.set({ shouldAskBeforeDeletingAttachments: true });
    await harness.run('for (const n of [1, 2]) await app.fileManager.trashFile(app.vault.getFileByPath(`ask/${n}.md`))');
    expect(await answerList(['ask/assets/keep.png'], 'Delete')).toEqual({ off: [], on: ['ask/assets/1.png', 'ask/assets/2.png', 'ask/assets/keep.png'] });
    expect(await h.list('ask')).toEqual(['ask/3.md', 'ask/assets/3.png', 'ask/assets/keep.png']);
  });

  it('deletes nothing when the window is cancelled', async () => {
    await harness.run('await app.fileManager.trashFile(app.vault.getFileByPath("ask/3.md"))');
    await answerList([], 'Cancel');
    expect(await h.list('ask')).toEqual(['ask/assets/3.png', 'ask/assets/keep.png']);
  });

  it('lists only the attachments that nothing uses, with nothing selected', async () => {
    await start('delete-unused-attachments');
    expect(await answerList(['unused/free.png'], 'Delete selected')).toEqual({ off: ['ask/assets/3.png', 'ask/assets/keep.png', 'unused/free.png', 'unused/other.pdf'], on: [] });
    expect(await h.exists('unused/free.png')).toBe(false);
    expect(await h.exists('.trash/free.png') || await h.exists('.trash/unused/free.png')).toBe(true);
    expect(await h.list('unused')).toHaveLength(7);
  });

  it('fixes broken links by alias, and by title only when the user agrees', async () => {
    await h.command('fix-broken-links', ['Fix the chosen links']);
    expect(await h.read('alias/n.md')).toBe('[[target|Second Name]] [[Big Title]] [m](target.md)\n\n| a |\n| --- |\n| [[target]] |\n');
  });

  it('shortens a name that is too long, and updates the link', async () => {
    await h.command('fix-incompatible-paths', ['Rename']);
    const short = 'я'.repeat(126);
    expect(await h.list('long')).toEqual(['long/n.md', `long/${short}.md`]);
    expect(await h.read('long/n.md')).toBe(`[l](${short}.md)`);
  });
});
