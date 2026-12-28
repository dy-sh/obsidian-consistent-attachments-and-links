import { describe, expect, it } from 'vitest';

import { basename, dirname, getPathListError, isInFolder, join, PathMatcher, relativePath, splitExtension } from '../../src/paths.ts';

describe('paths', () => {
  it('splits and joins', () => {
    expect([basename('a/b.md'), basename('b.md'), dirname('a/b.md'), dirname('b.md')]).toEqual(['b.md', 'b.md', 'a', '']);
    expect(join('a/b', '../c.md')).toBe('a/c.md');
    expect(join('a', './x')).toBe('a/x');
    expect(join('/')).toBe('');
    expect(join('a', '../../x')).toBeNull();
  });

  it('makes relative paths', () => {
    expect(relativePath('', 'a/b.md')).toBe('a/b.md');
    expect(relativePath('a', 'a/b.md')).toBe('b.md');
    expect(relativePath('a/b', 'a/c/d.png')).toBe('../c/d.png');
    expect(relativePath('a', 'a')).toBe('../a');
  });

  it('splits compound extensions', () => {
    expect(splitExtension('d.excalidraw.md', ['.excalidraw.md'])).toEqual({ extension: '.excalidraw.md', stem: 'd' });
    expect(splitExtension('a.b.png')).toEqual({ extension: '.png', stem: 'a.b' });
    expect(splitExtension('.hidden')).toEqual({ extension: '', stem: '.hidden' });
  });

  it('does not take a sibling with the same beginning for a child', () => {
    expect(isInFolder('ab/c', 'a')).toBe(false);
    expect(isInFolder('a/c', 'a')).toBe(true);
    expect(isInFolder('x', '')).toBe(true);
  });
});

describe('PathMatcher', () => {
  const matches = (entry: string, path: string): boolean => new PathMatcher([entry]).matches(path);

  it('matches a path and what is inside it', () => {
    expect(matches('a/b', 'a/b')).toBe(true);
    expect(matches('a/b/', 'a/b/c.md')).toBe(true);
    expect(matches('a/b', 'a/bc.md')).toBe(false);
    expect(matches('A/b', 'a/B/c.md')).toBe(true);
  });

  it('matches globs', () => {
    expect(matches('*.pdf', 'x/y.pdf')).toBe(true);
    expect(matches('*.pdf', 'x/y.pdf.md')).toBe(false);
    expect(matches('a/*.md', 'a/b/c.md')).toBe(false);
    expect(matches('a/**/*.md', 'a/b/c.md')).toBe(true);
    expect(matches('a/**/*.md', 'a/c.md')).toBe(true);
    expect(matches('*_files/', 'x/page_files/i.png')).toBe(true);
    expect(matches('a (?).md', 'a (1).md')).toBe(true);
  });

  it('matches regular expressions and reports invalid ones', () => {
    expect(matches('/\\.pdf$/i', 'a.PDF')).toBe(true);
    expect(getPathListError(['a', '/(/'])).toContain('/(/');
    expect(getPathListError(['a', '*.md', '/x/'])).toBeNull();
  });

  it('matches nothing when empty', () => {
    expect(new PathMatcher(['', ' ']).isEmpty).toBe(true);
  });
});
