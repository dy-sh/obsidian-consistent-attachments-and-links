/**
 * Obsidian does not index files that are named in HTML, such as `<img src="…">`, in Bases, in properties without a
 * link, such as `cover: image.png`, or in code blocks, which other plugins turn into maps and galleries. These functions find such names in the text. They would rather find too much: then a file is kept in place, and nothing breaks.
 */

const ATTRIBUTES = /\b(?:background|data|href|poster|src|srcset|style)\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/gi;
/** The opening line may also start a list item. */
const CODE_BLOCKS = /^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)*(`{3,}(?!.*`)|~{3,})[\s\S]*?(?:^[ \t>]*\1[`~]*[ \t\r]*$|$(?![\s\S]))/gm;
/** An image written into the note itself can take megabytes and names no file. */
const DATA_URIS = /\bdata:[\w+.\-/]*[;,][^\s"')>]*/gi;
const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
/** Obsidian knows a property that is a wikilink as a whole, and updates it. It does not know `![[image.png]]` or a link inside other text. */
const PROPERTY_LINKS = /"\[\[[^\]\n"]*\]\]"|'\[\[[^\]\n']*\]\]'/g;
/** `![][id]` with `[id]: image.png` below. Obsidian does not index the second part as a link. A footnote is not one. */
const REFERENCES = /^[ \t>]*\[(?!\^)[^\]\n]+\]:[ \t]*(<[^>\n]*>|\S+)/gm;
const HTML_COMMENTS = /<!--[\s\S]*?(?:-->|$(?![\s\S]))/g;
/** What comes before the value: `cover: ` or `  - `. */
const PROPERTY_KEYS = /^[ \t]*(?:-[ \t]+)*(?:[^:\n"']+:[ \t]+)?/gm;
const NAMED_ENTITIES: Readonly<Record<string, string>> = { amp: '&', apos: '\'', gt: '>', lt: '<', nbsp: '\u00A0', quot: '"' };
const PATH_DELIMITERS = /["'`=([|\n<>{}:]/;

/**
 * The parts of a note, or of a `.base` file, that may name files without links. Empty for many notes.
 * @param indexedLinks - The links in properties that Obsidian knows. It knows none when it cannot read the properties.
 */
export function getMentionText(content: string, isBase: boolean, indexedLinks?: ReadonlySet<string>): string {
  const parts = isBase
    ? [content]
    : [(FRONTMATTER.exec(content)?.[1] ?? '').replace(PROPERTY_LINKS, (link) => !indexedLinks || indexedLinks.has(link.slice(1, -1)) ? '' : link).replace(PROPERTY_KEYS, ''),
      ...[HTML_COMMENTS, REFERENCES].flatMap((expression) => [...content.matchAll(expression)].map((match) => match[1] ?? match[0])), ...[...content.matchAll(ATTRIBUTES)].map((match) => match[1] ?? ''), ...[...content.matchAll(CODE_BLOCKS)].map((match) => match[0])];
  const text = parts.map((part) => part.replace(DATA_URIS, '')).filter((part) => !/^["'\s]*$/.test(part)).join('\n').normalize('NFC');
  const decoded = decode(text);
  return decoded === text ? text : `${text}\n${decoded}`;
}

/** The text in a form in which names can be searched in lower case, whether they are encoded or not. */
export function getSearchText(text: string): string {
  return `${text.normalize('NFC')}\n${decode(text)}`.toLowerCase();
}

/** The paths in the text that end with the file name, as they are written there. */
export function findMentionedPaths(text: string, fileName: string): string[] {
  const result = new Set<string>();
  const name = fileName.toLowerCase();
  const lower = text.toLowerCase();
  // For a few letters the lower case is longer, and then positions in the two texts differ.
  const source = lower.length === text.length ? text : lower;
  for (let index = lower.indexOf(name); index !== -1; index = lower.indexOf(name, index + 1)) {
    let start = index;
    while (start > 0 && !PATH_DELIMITERS.test(source.charAt(start - 1))) {
      start--;
    }
    const folder = source.slice(start, index);
    // Otherwise it is the end of a longer name: `my photo.png` does not name `photo.png`, but `url(a b/photo.png` does.
    if (folder === '' || /[/\\,\s]$/.test(folder)) {
      result.add(source.slice(start, index + name.length).trimStart());
    }
  }
  return [...result];
}

function decode(text: string): string {
  return text
    .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (entity: string, decimal?: string, hex?: string, name?: string) => {
      if (name !== undefined) {
        return NAMED_ENTITIES[name.toLowerCase()] ?? entity;
      }
      const code = decimal === undefined ? parseInt(hex ?? '', 16) : parseInt(decimal, 10);
      return code <= 0x10FFFF ? String.fromCodePoint(code) : entity;
    })
    .replace(/(?:%[\da-f]{2})+/gi, (encoded) => {
      try {
        return decodeURIComponent(encoded);
      } catch {
        return encoded;
      }
    })
    .normalize('NFC');
}
