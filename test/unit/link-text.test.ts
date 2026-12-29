import { describe, expect, it } from 'vitest';

import { formatLinkText, type LinkText, parseLinkText, toMarkdownLink, toWikilink } from '../../src/link-text.ts';

function parse(text: string): LinkText {
  const link = parseLinkText(text);
  if (!link) {
    throw new Error(`Not a link: ${text}`);
  }
  return link;
}

describe('link text', () => {
  it.each([
    '[[note]]',
    '![[a/b.png|200]]',
    '[[note#Heading|text]]',
    String.raw`[[note\|cell]]`,
    '[[#Heading]]',
    '[[note|]]',
    '[t](a%20b.md)',
    '[t](<a b.md>)',
    '[t](a.md#H%20x)',
    '[t](a.md "title")',
    '![](i.png)',
    '![a|100](i.png)',
    '[![x](i.png)](a.md)',
    '[t](a%28b%29.md)',
    '[t](100%25.md)',
    '[t](#x)'
  ])('keeps %s as it is', (text) => {
    expect(formatLinkText(parse(text))).toBe(text);
  });

  it('reads the parts', () => {
    expect(parse('[t](a%20b.md#H "x")')).toMatchObject({ isWiki: false, path: 'a b.md', subpath: '#H', text: 't', title: ' "x"' });
    expect(parse(String.raw`![[a b#c\|d]]`)).toMatchObject({ isEmbed: true, isWiki: true, path: 'a b', subpath: '#c', text: 'd' });
    expect(parseLinkText('plain')).toBeNull();
  });

  it('writes headings and names that need encoding', () => {
    expect(toMarkdownLink(parse('[[a#1) Intro 100%]]'), 'a.md', 'a')).toBe('[a](a.md#1%29%20Intro%20100%25)');
    expect(formatLinkText(parse('[a](a%23b.md#H)'))).toBe('[a](a%23b.md#H)');
    expect(formatLinkText(parse('[a](<a%23b c.md>)'))).toBe('[a](<a%23b c.md>)');
  });

  it('turns Markdown links into wikilinks', () => {
    const convert = (text: string, path: string, isInTable = false): null | string => toWikilink(parse(text), path, path, isInTable);
    expect(convert('[x](f/n%20o.md#A%20b)', 'n o')).toBe('[[n o#A b|x]]');
    expect(convert('[n](n.md)', 'n')).toBe('[[n]]');
    expect(convert('![](i.png)', 'i.png')).toBe('![[i.png]]');
    expect(convert('![200](i.png)', 'i.png', true)).toBe(String.raw`![[i.png\|200]]`);
    expect(convert('[a](n.md "title")', 'n')).toBeNull();
    expect(convert(String.raw`[a \[b\]](n.md)`, 'n')).toBeNull();
    expect(convert('[![](i.png)](n.md)', 'n')).toBeNull();
    expect(convert('[a](n.md)', 'n#1')).toBeNull();
    expect(convert(String.raw`[\`C:\_tmp\`](n.md)`.replaceAll('\\`', '`'), 'n')).toBeNull();
    expect(convert(String.raw`[snake\_case \* x](n.md)`, 'n')).toBe('[[n|snake_case * x]]');
  });

  it('keeps a broken percent sign', () => {
    expect(parse('[t](100%.md)').path).toBe('100%.md');
  });

  it('turns wikilinks into Markdown links', () => {
    expect(toMarkdownLink(parse('[[n#A b|x]]'), 'f/n o.md', 'x')).toBe('[x](f/n%20o.md#A%20b)');
    expect(toMarkdownLink(parse('[[n]]'), 'n.md', 'n')).toBe('[n](n.md)');
    expect(toMarkdownLink(parse('![[i.png|200]]'), 'i.png', '200')).toBe('![200](i.png)');
    expect(toMarkdownLink(parse('![[i.png]]'), 'i.png', 'i.png')).toBe('![](i.png)');
    expect(toMarkdownLink(parse('[[n|a [b]]]'), 'n.md', 'a [b]')).toBe(String.raw`[a \[b\]](n.md)`);
  });
});
