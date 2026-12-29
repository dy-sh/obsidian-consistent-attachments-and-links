/** One link as it is written in a note, split into the parts that can change independently. */
export interface LinkText {
  readonly isAngled: boolean;
  readonly isEmbed: boolean;
  readonly isWiki: boolean;
  /** Decoded path without the subpath. Empty for a link inside the same note, such as `#Heading`. */
  readonly path: string;
  /** `|`, or `\|` inside a table. */
  readonly separator: string;
  /** The subpath as written, with its `#`, or an empty string. */
  readonly subpath: string;
  /** The display text as written, or `null` when a wikilink has none. */
  readonly text: null | string;
  /** The Markdown title with the whitespace before it, or an empty string. */
  readonly title: string;
}

const WIKI_LINK = /^(!?)\[\[([\s\S]*?)(?:(\\?\|)([\s\S]*))?\]\]$/;
const MARKDOWN_LINK = /^(!?)\[([\s\S]*)\]\(\s*(?:<([^<>\n]*)>|(\S*?))(\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)$/;

export function parseLinkText(original: string): LinkText | null {
  const wiki = WIKI_LINK.exec(original);
  if (wiki) {
    const { path, subpath } = splitSubpath(wiki[2] ?? '');
    return {
      isAngled: false,
      isEmbed: wiki[1] === '!',
      isWiki: true,
      path: path.trim(),
      separator: wiki[3] ?? '|',
      subpath,
      text: wiki[4] ?? null,
      title: ''
    };
  }

  const markdown = MARKDOWN_LINK.exec(original);
  if (!markdown) {
    return null;
  }
  const { path, subpath } = splitSubpath(markdown[3] ?? markdown[4] ?? '');
  return {
    isAngled: markdown[3] !== undefined,
    isEmbed: markdown[1] === '!',
    isWiki: false,
    path: decodePath(path),
    separator: '|',
    subpath,
    text: markdown[2] ?? '',
    title: markdown[5] ?? ''
  };
}

export function formatLinkText(link: LinkText): string {
  const prefix = link.isEmbed ? '!' : '';
  if (link.isWiki) {
    return `${prefix}[[${link.path}${link.subpath}${link.text === null ? '' : `${link.separator}${link.text}`}]]`;
  }
  // A `#` in the name of a file would start a heading.
  const path = link.isAngled ? link.path.replaceAll('#', '%23') : encodePath(link.path).replaceAll('#', '%23');
  const target = link.isAngled ? `<${path}${link.subpath}>` : `${path}${link.subpath}`;
  return `${prefix}[${link.text ?? ''}](${target}${link.title})`;
}

/** Turns a wikilink into a Markdown link. `path` is the new path, and `displayText` what Obsidian shows for the link. */
export function toMarkdownLink(link: LinkText, path: string, displayText: string): string {
  const raw = link.text ?? (link.isEmbed && !/\.md$/i.test(path) ? '' : displayText);
  return formatLinkText({
    ...link,
    isWiki: false,
    path,
    // A space or a `)` would end the link.
    subpath: encodePath(link.subpath),
    // A single backslash at the end would escape the bracket that ends the text.
    text: raw.replace(/\\?[[\]]/g, (match) => match.startsWith('\\') ? match : `\\${match}`).replace(/\\+$/, (match) => match.length % 2 === 0 ? match : `${match}\\`)
  });
}

/** Turns a Markdown link into a wikilink, or returns `null` when a wikilink cannot say the same. `name` is what Obsidian shows for a wikilink without a text. */
export function toWikilink(link: LinkText, path: string, name: string, isInTable: boolean): null | string {
  // In code, a backslash is a part of the text.
  if (link.text?.includes('`') === true && link.text.includes('\\')) {
    return null;
  }
  const text = (link.text ?? '').replace(/\\([!-/:-@[-`{-~])/g, '$1');
  const subpath = decodePath(link.subpath);
  if (link.title !== '' || /[[\]|\n]/.test(text) || /[[\]|#^]/.test(path) || /[[\]|\n]/.test(subpath)) {
    return null;
  }
  const isTextNeeded = link.isEmbed ? text !== '' : text !== name || subpath !== '';
  return formatLinkText({ ...link, isWiki: true, path, separator: isInTable ? '\\|' : '|', subpath, text: isTextNeeded ? text : null });
}

export function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function encodePath(path: string): string {
  // eslint-disable-next-line no-control-regex -- Control characters end a Markdown link target.
  return path.replace(/[\u0000-\u0020%()<>\\]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}

function splitSubpath(target: string): { path: string; subpath: string } {
  const index = target.indexOf('#');
  return index === -1 ? { path: target, subpath: '' } : { path: target.slice(0, index), subpath: target.slice(index) };
}
