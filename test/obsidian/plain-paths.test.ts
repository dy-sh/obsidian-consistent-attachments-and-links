import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

const DELETION_TIME = 2500;

let harness: ObsidianHarness;
let h: Helpers;

beforeAll(async () => {
  harness = await ObsidianHarness.start({
    appConfig: { alwaysUpdateLinks: false, attachmentFolderPath: './Assets', newLinkFormat: 'relative', trashOption: 'local', useMarkdownLinks: true },
    files: {
      'uses.md': '---\ncover: pics/i.png\ntitle: Target\n---\n<img src="pics/i.png"> <img src="pics/i.png" width="9"> `<img src="pics/i.png">` <a href="Target.md">t</a>',
      'pics/i.png': 'x',
      'uses.base': 'filters:\n  and:\n    - file.hasLink("pics/i.png")\n    - file.inFolder("pics")\nviews:\n  - type: table\n    name: T\n',
      'Target.md': 'x',
      'own/n.md': '---\nbanner: own/assets/b.png\n---\n![](assets/b.png) <img src="assets/b.png">',
      'own/assets/b.png': 'x',
      'fixed/n.md': '![](assets/f.png)\n\n```gallery\nfixed/assets/f.png\n```',
      'fixed/assets/f.png': 'x',
      'nest/n.md': 'a [![s](assets/s.png)](assets/big.png) b [t](t.md)',
      'nest/t.md': 'x',
      'nest/assets/s.png': 'x',
      'nest/assets/big.png': 'x',
      'nest/other.md': '![](assets/s.png) ![](assets/big.png)',
      'C#/n.md': '![](assets/sharp.png)',
      'C#/m.md': '![](assets/sharp.png)',
      'C#/assets/sharp.png': 'x',
      '2022/note.md': '[](invoice.pdf) ![](assets/deep/pic.png)',
      '2022/invoice.pdf': 'x',
      '2022/assets/deep/pic.png': 'x',
      '2023/invoice.pdf': 'a document',
      '2023/assets/deep/pic.png': 'another picture',
      'yaml/a.md': '![](assets/logo.png) ![](assets/ref.png) ![](assets/card%201.png) ![[t.base]]',
      'yaml/b.md': '---\ntitle: My note: part 2\ncover: "[[logo.png]]"\n---\n![x][id]\n\n[id]: assets/ref.png',
      'yaml/c.canvas': '{"nodes":[{"id":"1","type":"text","text":"<img src=\\"CARD%201.png\\">","x":0,"y":0,"width":9,"height":9}],"edges":[]}',
      'yaml/t.base': 'views:\n  - type: table\n    name: T\n',
      'yaml/assets/logo.png': 'x',
      'yaml/assets/ref.png': 'x',
      'yaml/assets/card 1.png': 'x',
      'web/a.md': '![](page_files/p.png)',
      'web/b.md': '[](page_files/x.html)',
      'web/page_files/p.png': 'x',
      'web/page_files/x.html': 'x',
      'site/n.md': '![](q_files/p.png)',
      'site/q_files/p.png': 'x',
      'site/q_files/x.html': 'x',
      'conv/n.md': '[x](t.md#1%29%20A) [t](t.md) ![](assets/k.png) [no](https://a.b) [t](t.md "title")\n\n| a |\n| --- |\n| [c](t.md) |\n',
      'conv/w.md': '[[t#1) A]] [[t#100% b]]',
      'conv/t.md': '# 1) A\n\n# 100% b',
      'conv/assets/k.png': 'x',
      'all/n.md': 'a [![s](Assets/s.png)](Assets/big.png)\n\n[t](t.md)',
      'all/t.md': 'x',
      'all/Assets/s.png': 'x',
      'all/Assets/big.png': 'x',
      'C# x/a b.md': 'x',
      'sp/n.md': '[l](../C%23%20x/a%20b.md)',
      'sp/c d.md': 'x',
      'sp/m.md': '[l](c%20d.md)',
      'P1/note.md': '![](image.png) [t](tasks.md) <img src="img/a.png">',
      'P1/image.png': 'x',
      'P1/tasks.md': 'x',
      'P1/img/a.png': 'x',
      'P2/image.png': 'other',
      'P2/tasks.md': 'other',
      'P2/img/a.png': 'other',
      'Folder/Folder.md': 'x',
      'q.base': 'filters:\n  and:\n    - file.hasLink("Folder")\n    - file.hasLink("Folder/Folder")\n    - file.inFolder("Folder")\nviews:\n  - type: table\n    name: T\n',
      'edit/n.md': 'x [![](s.png)](b.png)\n\ny ![](s.png) z',
      'edit/s.png': 'x',
      'edit/b.png': 'x',
      'pct/n.md': 'a ![](p/50%25%20off.png)\n\nb [t](t.md)\n\nc ![](p/50%25%20off.png) ![](p/later.png)',
      'pct/t.md': 'x',
      'pct/p/50% off.png': 'x',
      'pct/p/later.png': 'x',
      'my.md': 'My own note'
    },
    pluginData: { attachmentUnitFolderPaths: ['*_files'], consistencyReportFile: 'my', shouldDeleteAttachmentsWithNote: true, shouldMoveAttachmentsWithNote: true }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

async function remove(...paths: string[]): Promise<void> {
  await harness.run(`for (const path of ${JSON.stringify(paths)}) await app.fileManager.trashFile(app.vault.getAbstractFileByPath(path))`);
  await h.wait(DELETION_TIME);
}

describe('paths that Obsidian does not update', () => {
  it('follow a renamed attachment, folder and note', async () => {
    await h.move('pics/i.png', 'pics/new name.png');
    await h.move('pics', 'photos');
    await h.move('Target.md', 'to/Target 2.md');
    expect(await h.read('uses.md')).toBe('---\ncover: photos/new name.png\ntitle: Target\n---\n<img src="photos/new name.png"> <img src="photos/new name.png" width="9"> `<img src="pics/i.png">` <a href="to/Target 2.md">t</a>');
    expect(await h.read('uses.base')).toBe('filters:\n  and:\n    - file.hasLink("photos/new name.png")\n    - file.inFolder("photos")\nviews:\n  - type: table\n    name: T\n');
  });

  it('in a base tell a folder from the note with the same name', async () => {
    await h.move('Folder', 'Work');
    expect(await h.read('q.base')).toContain('file.hasLink("Folder")\n    - file.hasLink("Work/Folder")\n    - file.inFolder("Work")');
  });

  it.each([[['image.png', 'tasks.md', 'img', 'note.md']], [['note.md', 'img', 'tasks.md', 'image.png']]])('stay right when %j move at once, with namesakes elsewhere', async (names) => {
    const target = names[0] === 'note.md' ? 'P1' : 'Archive';
    const from = target === 'P1' ? 'Archive' : 'P1';
    await harness.run(`if (!app.vault.getFolderByPath('${target}')) await app.vault.createFolder('${target}');
      await app.fileManager.runAsyncLinkUpdate(async () => { for (const name of ${JSON.stringify(names)}) await app.vault.rename(app.vault.getAbstractFileByPath('${from}/' + name), '${target}/' + name); });`);
    await h.wait(500);
    expect(await h.read(`${target}/note.md`)).toBe('![](image.png) [t](tasks.md) <img src="img/a.png">');
  });

  it('stay right when the note moves with its attachments', async () => {
    await h.move('own/n.md', 'own2/n.md');
    expect(await h.list('own2')).toEqual(['own2/Assets/b.png', 'own2/n.md']);
    expect(await h.read('own2/n.md')).toBe('---\nbanner: own2/Assets/b.png\n---\n![](Assets/b.png) <img src="Assets/b.png">');
  });

  it('keep the attachment in place when they are in a code block', async () => {
    await h.move('fixed/n.md', 'fixed2/n.md');
    expect(await h.list('fixed')).toEqual(['fixed/assets/f.png']);
    expect(await h.read('fixed2/n.md')).toContain('![](../fixed/assets/f.png)');
  });
});

describe('links that are hard to rewrite', () => {
  it('a link around an image', async () => {
    await h.move('nest/n.md', 'nest2/n.md');
    expect(await h.read('nest2/n.md')).toBe('a [![s](../nest/assets/s.png)](../nest/assets/big.png) b [t](../nest/t.md)');
  });

  it('a link around an image, which Obsidian garbles by itself', async () => {
    await h.move('nest/assets/big.png', 'nest/assets/a longer name.png');
    await h.move('nest/assets/s.png', 'nest/assets/s2.png');
    await h.move('nest/assets', 'nest/files');
    expect(await h.read('nest2/n.md')).toBe('a [![s](../nest/files/s2.png)](../nest/files/a%20longer%20name.png) b [t](../nest/t.md)');
  });

  it('a link around an image, without losing what is typed meanwhile', async () => {
    await harness.run(`const { vault } = app; const original = vault.process; let isTyped = false;
      vault.process = async function (file, change) {
        const result = await original.call(this, file, change);
        if (!isTyped && file.path === 'edit/n.md') { isTyped = true; const text = await vault.read(file); await vault.modify(file, text.split('\\n').map((line, index) => index === 0 ? line + ' typed' : line).join('\\n')); }
        return result;
      };
      try { await app.fileManager.renameFile(vault.getFileByPath('edit/b.png'), 'edit/long name.png'); } finally { vault.process = original; }`);
    await h.wait(500);
    expect(await h.read('edit/n.md')).toContain(' typed');
  });

  it('a link around an image, when all of them move', async () => {
    await h.move('all/n.md', 'all2/n.md');
    expect(await h.list('all2')).toEqual(['all2/Assets/big.png', 'all2/Assets/s.png', 'all2/n.md']);
    expect(await h.read('all2/n.md')).toBe('a [![s](Assets/s.png)](Assets/big.png)\n\n[t](../all/t.md)');
  });

  it('a note that moves into a folder with # and a space', async () => {
    await h.move('sp/c d.md', 'C# x/c d.md');
    expect(await harness.run('return Object.keys(app.metadataCache.resolvedLinks["sp/m.md"])')).toEqual(['C# x/c d.md']);
  });

  it('names with a percent sign, which Obsidian does not encode', async () => {
    await h.move('pct/p/50% off.png', 'pct/q/50% off.png');
    await h.move('pct/p/later.png', 'pct/q/5% more.png');
    expect(await h.read('pct/n.md')).toBe('a ![](q/50%25%20off.png)\n\nb [t](t.md)\n\nc ![](q/50%25%20off.png) ![](q/5%25%20more.png)');
  });

  it('a path through a folder with #', async () => {
    await h.move('C#/n.md', 'D/n.md');
    expect(await harness.run('return Object.keys(app.metadataCache.resolvedLinks["D/n.md"])')).toEqual(['C#/assets/sharp.png']);
  });

  it('wikilinks and headings with brackets and percent signs', async () => {
    await h.open('conv/w.md');
    await h.command('replace-all-wikilinks-with-markdown-links-current-note');
    expect(await h.read('conv/w.md')).toBe('[t](t.md#1%29%20A) [t](t.md#100%25%20b)');
    expect(await harness.run('return app.metadataCache.getFileCache(app.vault.getFileByPath("conv/w.md")).links.map((l) => l.link)')).toEqual(['t.md#1) A', 't.md#100% b']);
  });

  it('Markdown links into wikilinks', async () => {
    await h.open('conv/n.md');
    await h.command('replace-all-markdown-links-with-wikilinks-current-note');
    await h.command('replace-all-markdown-embeds-with-wiki-embeds-current-note');
    expect(await h.read('conv/n.md')).toBe('[[t#1) A|x]] [[t]] ![[assets/k.png]] [no](https://a.b) [t](t.md "title")\n\n| a |\n| --- |\n| [[t\\|c]] |\n');
  });

  it('asks before it converts the whole vault', async () => {
    await h.command('replace-all-wikilinks-with-markdown-links', ['Cancel']);
    expect(await h.read('conv/n.md')).toContain('[[t]]');
  });
});

describe('deleting', () => {
  it('never takes a namesake from another folder', async () => {
    await remove('2022/invoice.pdf', '2022/assets/deep/pic.png');
    await remove('2022/note.md');
    expect(await h.list('2023')).toEqual(['2023/assets/deep/pic.png', '2023/invoice.pdf']);
  });

  it('keeps what unreadable properties, references and cards use, and bases', async () => {
    await remove('yaml/a.md');
    expect(await h.list('yaml')).toEqual(['yaml/assets/card 1.png', 'yaml/assets/logo.png', 'yaml/assets/ref.png', 'yaml/b.md', 'yaml/c.canvas', 'yaml/t.base']);
  });

  it('keeps a folder that counts as one attachment whole', async () => {
    await h.move('web/a.md', 'web2/a.md');
    await remove('web2/a.md');
    expect(await h.list('web')).toEqual(['web/b.md', 'web/page_files/p.png', 'web/page_files/x.html']);
    await h.move('site/n.md', 'site2/n.md');
    expect(await h.list('site2')).toEqual(['site2/n.md', 'site2/q_files/p.png', 'site2/q_files/x.html']);
    expect(await h.read('site2/n.md')).toBe('![](q_files/p.png)');
  });

  it('never replaces a note with the report', async () => {
    await h.command('check-consistency');
    expect(await h.read('my.md')).toBe('My own note');
    await h.set({ consistencyReportFile: 'report' });
    await h.command('check-consistency');
    await h.command('check-consistency');
    expect(await h.read('report.md')).toMatch(/^# Bad links/);
  });
});
