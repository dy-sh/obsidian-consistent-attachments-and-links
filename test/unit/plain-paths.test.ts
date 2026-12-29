import { describe, expect, it } from 'vitest';

import { decodePlainPath, encodePlainPath, findPlainPaths, replacePlainPaths } from '../../src/plain-paths.ts';

function find(content: string, isBase = false): string[] {
  return findPlainPaths(content, isBase).map((path) => {
    expect(content.slice(path.start, path.end)).toBe(path.text);
    return path.text;
  });
}

describe('paths outside links', () => {
  it('are found in properties, with CRLF too', () => {
    expect(find('---\ntitle: a: b\r\ncover: a/i.png\r\nq: "x/y z.png"\nlist:\n  - p.png\n  - src: \'k/l.png\'\nurl: https://x/y.png\nl: "[[z.png]]"\n---\nz: q.png')).toEqual(['a/i.png', 'x/y z.png', 'p.png', 'k/l.png']);
  });

  it('are found in tags, but not in code', () => {
    expect(find('<img\n src="a%20b.png" alt="x"> `<img src="no.png">` <a href=\'t.md\'>\n```js\n<img src="no.png">\n```\n<img src="https://x/y.png"> <b data-src="no.png">')).toEqual(['a%20b.png', 't.md']);
  });

  it('are found in bases, only where a path is meant', () => {
    const base = 'filters:\n  - file.hasLink("a/i.png")\n  - file.inFolder(\'a\')\n  - file.folder == "b"\n  - status == "c"\n';
    expect(find(base, true)).toEqual(['a/i.png', 'a', 'b']);
    expect(find(`x\n\`\`\`base\n${base}\`\`\`\n`)).toEqual(['a/i.png', 'a', 'b']);
  });

  it('are replaced in the way they are written', () => {
    const content = '---\ncover: i.png\n---\n<img src="a%20b.png"> <img src="c d.png">';
    const paths = findPlainPaths(content, false);
    const replaced = replacePlainPaths(content, paths, paths.map((path) => encodePlainPath('n o/50%.png', path)));
    expect(replaced).toBe('---\ncover: n o/50%.png\n---\n<img src="n%20o/50%25.png"> <img src="n o/50%25.png">');
    expect(findPlainPaths(replaced, false).map(decodePlainPath)).toEqual(['n o/50%.png', 'n o/50%.png', 'n o/50%.png']);
    expect(paths.map((path) => encodePlainPath('Bob\'s: x.png', path))[0]).toBeNull();
  });

  it('stay quick to find in broken text', () => {
    const start = Date.now();
    for (const text of ['<a ', '<a "', '- ', 'a: ', '```base\n', '<img src="', '<img src=\'x\' ']) {
      find(text.repeat(20000));
      find(`---\n${text.repeat(20000)}\n---\n`);
    }
    expect(Date.now() - start).toBeLessThan(3000);
  });
});
