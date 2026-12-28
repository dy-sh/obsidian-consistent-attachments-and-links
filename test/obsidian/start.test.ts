import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

const NOTE_COUNT = 3000;

let harness: ObsidianHarness;
let h: Helpers;

beforeAll(async () => {
  const files: Record<string, string> = { 'n.md': '![](assets/i.png)', 'assets/i.png': 'x' };
  for (let index = 0; index < NOTE_COUNT; index++) {
    files[`big/${String(index % 50)}/note ${String(index)}.md`] = `[[note ${String((index + 1) % NOTE_COUNT)}]] ![[pic ${String(index)}.png]] ${index < 100 ? '[[n]]' : ''}`;
  }
  harness = await ObsidianHarness.start({
    appConfig: { attachmentFolderPath: './assets' },
    files,
    pluginData: { shouldDeleteAttachmentsWithNote: true, shouldMoveAttachmentsWithNote: true, shouldShowBackupWarning: true }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

describe('first start in a big vault', () => {
  it('turns off what moves and deletes files, and says so once', async () => {
    expect(await harness.run('return [...document.querySelectorAll(".modal")].some((m) => m.textContent.includes("Back up your vault"))')).toBe(true);
    expect(JSON.parse(await h.read('.obsidian/plugins/consistent-attachments-and-links/data.json'))).toMatchObject({
      shouldDeleteAttachmentsWithNote: false,
      shouldMoveAttachmentsWithNote: false,
      shouldShowBackupWarning: false
    });
  });

  it('renames a note with a hundred backlinks quickly', async () => {
    await h.set({ shouldMoveAttachmentsWithNote: true });
    const start = Date.now();
    await h.move('n.md', 'moved/n2.md');
    const duration = Date.now() - start;
    expect(await h.list('moved')).toEqual(['moved/assets/i.png', 'moved/n2.md']);
    expect(await h.read('big/7/note 7.md')).toBe('[[note 8]] ![[pic 7.png]] [[n2]]');
    expect(duration).toBeLessThan(15_000);
  });

  it('keeps the report of a very broken vault small', async () => {
    await h.command('check-consistency');
    const report = await h.read('consistency-report.md');
    expect(report).toContain('…and 2000 more');
    expect(report.length).toBeLessThan(1_000_000);
  });
});
