import { describe, expect, it, vi } from 'vitest';

import { applyChanges, type Ref } from '../../src/links.ts';

vi.mock('obsidian', () => ({}));

function change(original: string, newText: string): { newText: string; ref: Ref } {
  return { newText, ref: { displayText: '', isEmbed: false, key: 'k', line: 0, link: '', original, range: null } };
}

function apply(frontmatter: string, ...changes: { newText: string; ref: Ref }[]): string {
  const body = '\n[[Old]]';
  const result = applyChanges(frontmatter + body, frontmatter.length, changes);
  expect(result.endsWith(body)).toBe(true);
  return result.slice(0, -body.length);
}

describe('links in the text', () => {
  it('change together with the image inside them', () => {
    const inner = '![s](a/s.png)';
    const outer = `[${inner}](a/b.png)`;
    const content = `x ${outer} y [t](t.md)`;
    const at = (original: string, newText: string): { newText: string; ref: Ref } => {
      const start = content.indexOf(original);
      return { newText, ref: { ...change(original, newText).ref, key: null, range: { end: start + original.length, start } } };
    };
    const changes = [at(outer, `[${inner}](../long/b.png)`), at(inner, '![s](../long/s.png)'), at('[t](t.md)', '[t](../t.md)')];
    expect(applyChanges(content, 0, changes)).toBe('x [![s](../long/s.png)](../long/b.png) y [t](../t.md)');
    expect(applyChanges(content, 0, changes.slice(1))).toBe('x [![s](../long/s.png)](a/b.png) y [t](../t.md)');
  });
});

describe('links in properties', () => {
  it('are replaced in every property, but not in the text', () => {
    expect(apply('a: "[[Old]]"\nb: ["[[Old]]"]', change('[[Old]]', '[[New]]'))).toBe('a: "[[New]]"\nb: ["[[New]]"]');
  });

  it('keep the properties readable when a name has a quote', () => {
    expect(apply('a: \'[[Old]]\'', change('[[Old]]', '[[Bob\'s]]'))).toBe('a: \'[[Bob\'\'s]]\'');
    expect(apply('a: \'[[Bob\'\'s]]\'', change('[[Bob\'s]]', '[[New]]'))).toBe('a: \'[[New]]\'');
    expect(apply('a: "[[Old]]"', change('[[Old]]', '[[Say "x"]]'))).toBe(String.raw`a: "[[Say \"x\"]]"`);
    expect(apply('a: \'see [[Old]]\'', change('[[Old]]', '[[Bob\'s]]'))).toBe('a: \'see [[Old]]\'');
  });

  it('can swap their targets', () => {
    expect(apply('a: "[[A]]"\nb: "[[B]]"', change('[[A]]', '[[B]]'), change('[[B]]', '[[A]]'))).toBe('a: "[[B]]"\nb: "[[A]]"');
  });
});
