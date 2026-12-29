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
