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
    path: decode(path),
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
  const target = link.isAngled ? `<${link.path}${link.subpath}>` : `${encodePath(link.path)}${link.subpath}`;
  return `${prefix}[${link.text ?? ''}](${target}${link.title})`;
}

/** Turns a wikilink into a Markdown link. `path` is the new path, and `displayText` what Obsidian shows for the link. */
export function toMarkdownLink(link: LinkText, path: string, displayText: string): string {
  const raw = link.text ?? (link.isEmbed && !/\.md$/i.test(path) ? '' : displayText);
  return formatLinkText({
    ...link,
    isWiki: false,
    path,
    // Obsidian reads a heading with spaces in a Markdown link only when the spaces are encoded.
    subpath: link.subpath.replaceAll(' ', '%20'),
    text: raw.replace(/\\?[[\]]/g, (match) => match.startsWith('\\') ? match : `\\${match}`)
  });
}

function decode(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function encodePath(path: string): string {
  // eslint-disable-next-line no-control-regex -- Control characters end a Markdown link target.
  return path.replace(/[\u0000-\u0020%()<>\\]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}

function splitSubpath(target: string): { path: string; subpath: string } {
  const index = target.indexOf('#');
  return index === -1 ? { path: target, subpath: '' } : { path: target.slice(0, index), subpath: target.slice(index) };
}
