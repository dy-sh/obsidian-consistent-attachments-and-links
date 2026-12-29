import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

let harness: ObsidianHarness;
let h: Helpers;

beforeAll(async () => {
  harness = await ObsidianHarness.start({
    appConfig: { alwaysUpdateLinks: true, attachmentFolderPath: './assets', newLinkFormat: 'relative', trashOption: 'local', useMarkdownLinks: true },
    files: {
      'attachments/image.png': 'root',
      'notes/attachments/image.png': 'own',
      'notes/n.md': '![](attachments/image.png)',
      'todo.md': 'root',
      'P/todo.md': 'own',
      'P/sub/n.md': '[t](../todo.md) [[../todo]]',
      'A/x.md': '[[A/todo]]',
      'A/todo.md': 'own',
      'B/n.md': '[p](plan.md) ![](img/p.png)',
      'B/plan.md': 'own',
      'B/img/p.png': 'own',
      'B2/old.md': 'other',
      'B2/img/p.png': 'other',
      'H/n.md': '![[H/x/twin.png]]',
      'H/x/twin.png': 'own',
      'twin.png': 'other',
      'photos/a.png': 'x',
      'cover.md': '---\ncover: photos/a.png\n---\n<img src="photos/a.png">',
      'conv/f.md': 'x',
      'conv/scan.pdf': 'x',
      'conv/n.md': '## See [[f]]\n\n## Other [[f]]\n\n[[f]]',
      'conv/o.md': '[[n#See f]]',
      'conv/cite.md': 'See [[1](scan.pdf)]. [b](scan.pdf)',
      'edit/s.png': 'x',
      'edit/big.png': 'x',
      'edit/n.md': '- [ ] pay the bill [![](s.png)](big.png)',

      'fail/a.md': '![](assets/a.png)',
      'fail/assets/a.png': 'x',
      'fail/b.md': 'x',
      'read/a.md': 'x',
      'read/bad.md': 'x',
      'read/o.md': '[a](a.md)',
      'read/lost.png': 'x'
    },
    pluginData: { shouldMoveAttachmentsWithNote: true }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

describe('files with the same name', () => {
  it('keeps a link on its file when Obsidian takes it for one to a namesake that is renamed', async () => {
    await h.move('attachments/image.png', 'attachments/cover.png');
    expect(await h.read('notes/n.md')).toBe('![](attachments/image.png)');
  });

  it('writes a path that does not lead to a namesake in the root of the vault', async () => {
    await h.move('P/sub/n.md', 'P/n.md');
    expect(await h.read('P/n.md')).toBe('[t](./todo.md) [[./todo]]');
    expect(await harness.run('return app.metadataCache.resolvedLinks["P/n.md"]')).toEqual({ 'P/todo.md': 2 });
    await h.open('A/x.md');
    await h.command('convert-all-link-paths-to-relative-current-note');
    expect(await h.read('A/x.md')).toBe('[[./todo]]');
  });

  it('keeps links on their files when another file takes the same path in the root of the vault', async () => {
    await h.move('B2/old.md', 'plan.md');
    await h.move('B2/img', 'img');
    expect(await harness.run('return app.metadataCache.resolvedLinks["B/n.md"]')).toEqual({ 'B/img/p.png': 1, 'B/plan.md': 1 });
    expect(await h.read('B/n.md')).toBe('[p](./plan.md) ![](./img/p.png)');
  });

  it('finds a path through a folder with # when there is a namesake', async () => {
    await harness.run('app.vault.setConfig("newLinkFormat", "absolute")');
    await h.move('H', 'H# 1');
    expect(await harness.run('return app.metadataCache.resolvedLinks["H# 1/n.md"]')).toEqual({ 'H# 1/x/twin.png': 1 });
    await harness.run('app.vault.setConfig("newLinkFormat", "relative")');
  });

  it('updates plain paths when a folder moves deeper under the same name', async () => {
    await harness.run('await app.vault.createFolder("archive")');
    await h.move('photos', 'archive/photos');
    expect(await h.read('cover.md')).toBe('---\ncover: archive/photos/a.png\n---\n<img src="archive/photos/a.png">');
  });
});

describe('conversions', () => {
  it('keep the links in headings that other links lead to', async () => {
    await h.open('conv/n.md');
    await h.command('replace-all-wikilinks-with-markdown-links-current-note');
    expect(await h.read('conv/n.md')).toBe('## See [[f]]\n\n## Other [f](f.md)\n\n[f](f.md)');
  });

  it('keep a link inside brackets', async () => {
    await h.open('conv/cite.md');
    await h.command('replace-all-markdown-links-with-wikilinks-current-note');
    expect(await h.read('conv/cite.md')).toBe('See [[1](scan.pdf)]. [[scan.pdf|b]]');
  });
});

describe('trouble during a move', () => {
  it('keeps an edit of a line that Obsidian garbles', async () => {
    await harness.run(`const { vault } = app; const original = vault.process; let isTyped = false;
      vault.process = async function (file, change) {
        const result = await original.call(this, file, change);
        if (!isTyped && file.path === 'edit/n.md') { isTyped = true; const text = await vault.read(file); await vault.modify(file, text.replace('- [ ] pay the', '- [x] the')); }
        return result;
      };
      try { await app.fileManager.renameFile(vault.getFileByPath('edit/big.png'), 'edit/maximal.png'); } finally { vault.process = original; }`);
    await h.wait(500);
    expect(await h.read('edit/n.md')).toMatch(/^- \[x\] the bill/);
  });

  it('moves the attachments of the notes that moved when another one could not', async () => {
    await harness.run(`await app.vault.createFolder('fail2'); const get = (path) => app.vault.getFileByPath(path);
      await app.fileManager.runAsyncLinkUpdate(async () => { await app.vault.rename(get('fail/a.md'), 'fail2/a.md'); throw new Error('locked'); }).catch(() => {});`);
    await h.wait(500);
    expect(await h.list('fail2')).toEqual(['fail2/a.md', 'fail2/assets/a.png']);
    expect(await h.read('fail2/a.md')).toBe('![](assets/a.png)');
  });

  it('renames files while a note cannot be read, and deletes nothing', async () => {
    await harness.run(`const { vault } = app; window.originalRead = vault.cachedRead; const bad = vault.getFileByPath('read/bad.md'); bad.stat.mtime++;
      vault.cachedRead = function (file) { return file === bad ? Promise.reject(new Error('offline')) : window.originalRead.call(this, file); };`);
    await h.move('read/a.md', 'read/c.md');
    expect(await h.read('read/o.md')).toBe('[c](c.md)');
    await h.command('delete-unused-attachments');
    expect(await harness.run('return document.querySelectorAll(".modal").length')).toBe(0);
    await harness.run('delete app.vault.cachedRead');
    expect(await h.exists('read/lost.png')).toBe(true);
  });
});
