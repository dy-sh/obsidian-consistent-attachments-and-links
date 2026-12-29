import { describe, expect, it } from 'vitest';

import { findNameProblems, findUnicodeTwins, getPortableName, type NamedItem } from '../../src/name-rules.ts';

function file(path: string, isFixed = false): NamedItem {
  return { isFile: true, isFixed, path };
}

function getNewNames(items: readonly NamedItem[]): Record<string, string> {
  return Object.fromEntries(findNameProblems(items, ['.excalidraw.md']).map(({ item, newName }) => [item.path, newName]));
}

describe('names', () => {
  it.each([
    ['a.md', 'a.md'],
    ['Заметка 1.md', 'Заметка 1.md'],
    ['.hidden', '.hidden'],
    ['a: b?.md', 'a- b-.md'],
    ['a#b^c[d].md', 'a-b-c-d-.md'],
    ['con.md', '_con.md'],
    ['NUL.tar.gz', '_NUL.tar.gz'],
    ['console.md', 'console.md'],
    ['e\u0301.md', '\u00E9.md']
  ])('turns the file name %s into %s', (name, expected) => {
    expect(getPortableName(name, true)).toBe(expected);
  });

  it('drops dots and spaces at the end of a folder name', () => {
    expect(getPortableName('Notes. ', false)).toBe('Notes');
    expect(getPortableName('v1.0', false)).toBe('v1.0');
    expect(getPortableName('...', false)).toBe('Untitled');
  });

  it('shortens names that are too long in bytes', () => {
    const getLength = (text: string): number => new TextEncoder().encode(text).length;
    expect(getPortableName(`${'a'.repeat(252)}.md`, true)).toBe(`${'a'.repeat(252)}.md`);
    expect(getPortableName(`${'я'.repeat(200)}.md`, true)).toBe(`${'я'.repeat(126)}.md`);
    expect(getPortableName('😀'.repeat(100), false)).toBe('😀'.repeat(63));
    expect(getLength(getPortableName(`Mr. ${'я'.repeat(200)}`, true))).toBeLessThanOrEqual(255);
    const names = Object.values(getNewNames([file(`${'я'.repeat(200)}1.md`), file(`${'я'.repeat(200)}2.md`), file(`a.${'я'.repeat(200)}`), file(`a.${'я'.repeat(201)}`)]));
    expect(new Set(names).size).toBe(4);
    expect(names.every((name) => getLength(name) <= 255)).toBe(true);
  });

  it('always gives a name that needs no further change', () => {
    for (const name of ['a: .md', ' con .txt', '???', 'x. ', '#', 'aux.', 'a.b?', '[.md']) {
      const once = getPortableName(name, true);
      expect(getPortableName(once, true)).toBe(once);
    }
  });

  it('finds names that differ only in letter case, in one folder', () => {
    expect(getNewNames([file('a/Photo.png'), file('a/photo.png'), file('b/photo.png'), file('a/PHOTO 1.png')])).toEqual({ 'a/photo.png': 'photo 2.png' });
    expect(getNewNames([{ isFile: false, path: 'Img' }, { isFile: false, path: 'img' }])).toEqual({ img: 'img 1' });
  });

  it('keeps the double extension of a drawing', () => {
    expect(getNewNames([file('D.excalidraw.md'), file('d.excalidraw.md')])).toEqual({ 'd.excalidraw.md': 'd 1.excalidraw.md' });
  });

  it('never gives two files the same name, or a name that exists', () => {
    expect(getNewNames([file('a?.md'), file('a*.md'), file('A-.md')])).toEqual({ 'a*.md': 'a- 1.md', 'a?.md': 'a- 2.md' });
  });

  it('leaves an excluded file alone, and changes the other one', () => {
    expect(getNewNames([file('A.md'), file('a.md', true)])).toEqual({ 'A.md': 'A 1.md' });
    expect(getNewNames([file('A.md', true), file('a.md', true), file('x?.md', true)])).toEqual({});
  });

  it('finds names that Obsidian takes for one', () => {
    expect(findUnicodeTwins(['\u00E9.md', 'e\u0301.md', 'b.md'])).toEqual([['\u00E9.md', 'e\u0301.md']]);
    expect(findUnicodeTwins(['A.md', 'a.md'])).toEqual([]);
  });
});
