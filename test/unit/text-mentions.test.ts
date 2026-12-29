import { describe, expect, it } from 'vitest';

import { findMentionedPaths, getMentionText } from '../../src/text-mentions.ts';

function find(content: string, name: string, isBase = false): string[] {
  return findMentionedPaths(getMentionText(content, isBase), name);
}

describe('names of files outside links', () => {
  it.each([
    ['<img src="a/i.png" width="5">', 'a/i.png'],
    ['<IMG width=5 SRC=\'i.png\'>', 'i.png'],
    ['<img src=a/i.png>', 'a/i.png'],
    ['text <video\n  poster = "x/I.PNG"></video>', 'x/I.PNG'],
    ['<div style="background: url(x/i.png)">', 'x/i.png'],
    ['<img data-src="i.png">', 'i.png'],
    ['```base\nfilters: file.hasLink("b/i.png")\n```', 'b/i.png'],
    ['> ~~~ base\n> x: "i.png"', 'i.png'],
    ['---\ncover: a/i.png\n---\ntext', 'a/i.png'],
    ['---\r\nimages:\r\n  - "b/i.png"\r\n---\r\ntext', 'b/i.png']
  ])('finds the file in %s', (content, path) => {
    expect(find(content, 'i.png')).toEqual([path]);
  });

  it('finds files in lists and nested properties', () => {
    expect(find('---\na:\n  - b/i.png\n  - src: c/i.png\n---\n', 'i.png')).toEqual(['b/i.png', 'c/i.png']);
    expect(find('---\na: [x.png, d/i.png]\n---\n', 'i.png')).toHaveLength(1);
  });

  it('decodes paths', () => {
    expect(find('<img src="a%20b/c%20d.png">', 'c d.png')).toEqual(['a b/c d.png']);
    expect(find('<img src="Tom &amp; J&#101;rry.png">', 'Tom & Jerry.png')).toEqual(['Tom & Jerry.png']);
    expect(find('<img src="%D1%84.png">', 'ф.png')).toEqual(['ф.png']);
    expect(find('<img src="e\u0301.png">', '\u00E9.png')).toEqual(['\u00E9.png']);
    expect(find('<img src="100%.png">', '100%.png')).toEqual(['100%.png']);
    expect(find('<img src="a%20b.png">', 'a%20b.png')).toEqual(['a%20b.png']);
  });

  it('finds files in the code blocks of other plugins', () => {
    expect(find('```leaflet\nimage: [[maps/i.png]]\n```', 'i.png')).toEqual(['maps/i.png']);
    expect(find('~~~gallery\na/i.png\n~~~', 'i.png')).toEqual(['a/i.png']);
  });

  it.each([
    '---\ncover: "![[i.png]]"\n---\n',
    '---\ncover: "![](i.png)"\n---\n',
    '---\ncover: "see [[i.png]] here"\n---\n',
    '---\nicon: data:image/png;base64,AAAA\ncover: i.png\n---\n',
    '- ```gallery\n  i.png\n  ```',
    '- ```js\n  x\n  ```\n\n```leaflet\nimage: i.png\n```',
    '````md\n```\ncode\n```\ni.png\n````',
    '```ad-note\n![](<i.png>)\n```',
    '```map\nurl:i.png\n```',
    '![x][id]\n\n[id]: i.png',
    '[id]: <i.png> "title"',
    '<!-- ![](i.png) -->'
  ])('finds the file in %j', (content) => {
    expect(find(content, 'i.png')).toContain('i.png');
  });

  it('does not trust links in properties that Obsidian could not read', () => {
    const content = '---\ntitle: a: b\ncover: "[[i.png]]"\n---\n';
    expect(findMentionedPaths(getMentionText(content, false, new Set()), 'i.png')).toEqual(['i.png']);
    expect(findMentionedPaths(getMentionText(content, false, new Set(['[[i.png]]'])), 'i.png')).toEqual([]);
  });

  it('finds every candidate of srcset', () => {
    expect(find('<img srcset="s.png 1x, big/l.png 2x">', 'l.png')).toHaveLength(1);
    expect(find('<img srcset="s.png 1x, big/l.png 2x">', 's.png')).toHaveLength(1);
  });

  it('reads the whole text of a base', () => {
    expect(find('filters:\n  and:\n    - file.hasLink("a/i.png")', 'i.png', true)).toEqual(['a/i.png']);
  });

  it('does not take other text for a use', () => {
    expect(find('---\ncover: "[[i.png]]"\nimages: ["[[a/i.png]]", \'[[i.png|x]]\']\n---\n', 'i.png')).toEqual([]);
    expect(find('---\ntitle: x\n---\ncover: i.png', 'i.png')).toEqual([]);
    expect(find('text\n---\ncover: i.png\n---', 'i.png')).toEqual([]);
    expect(find('i.png ![](i.png) [[i.png]] `i.png`', 'i.png')).toEqual([]);
    expect(find('<img src="my-i.png">', 'i.png')).toEqual([]);
    expect(find('```js\ncode\n```\ni.png\n\n```inline``` i.png', 'i.png')).toEqual([]);
    expect(getMentionText(`<img src="data:image/png;base64,${'A'.repeat(1000)}">`, false)).toBe('');
  });

  it('stays quick on long and broken text', () => {
    const start = Date.now();
    for (const text of ['src="', '<img src=', '```base\n', '= " \' ', 'style=(']) {
      find(text.repeat(50_000), 'i.png');
    }
    expect(Date.now() - start).toBeLessThan(3000);
  });
});
