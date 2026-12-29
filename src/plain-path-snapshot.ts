import type { App, TAbstractFile, TFile } from 'obsidian';

import { TFolder } from 'obsidian';

import type { Context } from './context.ts';

import { readMentions } from './attachments.ts';
import { basename, dirname, isInFolder, join, relativePath } from './paths.ts';
import { decodePlainPath, encodePlainPath, findPlainPaths, type PlainPath, replacePlainPaths } from './plain-paths.ts';

interface ExpectedPath {
  /** `ending`: Obsidian finds the file by the end of its path, and other programs do not find it. */
  readonly style: 'absolute' | 'ending' | 'name' | 'relative';
  readonly target: TAbstractFile;
  /** As it was written before the move. */
  readonly text: string;
}

/** Remembers the files that notes and bases name without links, such as in `<img src="…">`, and updates the paths after the files moved. */
export class PlainPathSnapshot {
  private readonly app: App;
  private readonly sources = new Map<TFile, (ExpectedPath | null)[]>();

  private constructor(app: App) {
    this.app = app;
  }

  /**
   * Covers the paths to the given files and folders, and the paths inside the given files.
   * @param earlier - The snapshots taken before other files of the same move. They take care of the paths that they cover.
   */
  public static async create(context: Context, moving: readonly TAbstractFile[], earlier: readonly PlainPathSnapshot[] = []): Promise<PlainPathSnapshot> {
    const { app } = context;
    const result = new PlainPathSnapshot(app);
    const folders = moving.filter((file) => file instanceof TFolder);
    const items = new Set<TAbstractFile>([...moving, ...app.vault.getAllLoadedFiles().filter((file) => folders.some((folder) => isInFolder(file.path, folder.path)))]);
    // A base can name a note without its extension.
    const names = new Set([...items].flatMap((item) => [item.name.toLowerCase(), item.name.toLowerCase().replace(/\.md$/, '')]));
    for (const [source, { plainNames }] of await readMentions(context)) {
      if (plainNames.size === 0 || (!items.has(source) && ![...plainNames].some((name) => names.has(name)))) {
        continue;
      }
      const paths = findPlainPaths(await app.vault.cachedRead(source), source.extension === 'base');
      const expected = paths.map((path, index) => {
        if (earlier.some(({ sources }) => sources.get(source)?.[index]?.text === path.text)) {
          return null;
        }
        const found = resolvePlainPath(app, path, source.path);
        return found && (items.has(found.target) || (items.has(source) && found.style === 'relative')) ? { ...found, text: path.text } : null;
      });
      if (expected.some((path) => path !== null)) {
        result.sources.set(source, expected);
      }
    }
    return result;
  }

  public async repair(): Promise<void> {
    for (const [source, expected] of this.sources) {
      if (this.app.vault.getFileByPath(source.path) !== source) {
        continue;
      }
      const update = (content: string): string => {
        const paths = findPlainPaths(content, source.extension === 'base');
        // The note was edited meanwhile, so the paths no longer pair up.
        if (paths.length !== expected.length) {
          return content;
        }
        return replacePlainPaths(content, paths, paths.map((path, index) => {
          const wanted = expected[index];
          return wanted?.text === path.text ? this.getNewText(source, path, wanted) : null;
        }));
      };
      const content = await this.app.vault.read(source);
      if (update(content) !== content) {
        await this.app.vault.process(source, update);
      }
    }
  }

  private getNewText(source: TFile, path: PlainPath, { style, target }: ExpectedPath): null | string {
    const current = resolvePlainPath(this.app, path, source.path);
    // Obsidian ignores letter case and finds a path by its end, and other programs do not.
    if (!target.parent || (current?.target === target && (current.style === style || current.style === 'relative'))) {
      return null;
    }
    const relative = relativePath(dirname(source.path), target.path);
    const isShort = path.kind === 'base-file' && !/\.md$/i.test(path.text);
    const absolute = isShort ? target.path.replace(/\.md$/i, '') : target.path;
    const fromRoot = `${path.text.startsWith('/') ? '/' : ''}${absolute}`;
    const newPath = { absolute: fromRoot, ending: fromRoot, name: target.name, relative: path.text.startsWith('./') ? `./${relative}` : relative }[style];
    const newText = encodePlainPath(newPath, path);
    const isRight = newText !== null && resolvePlainPath(this.app, { ...path, text: newText }, source.path)?.target === target;
    // The name alone may lead to a namesake now.
    return isRight ? newText : encodePlainPath(target.path, path);
  }
}

/** The file that a path names. The name must be written in full, so that `title: Index` is not taken for `Index.md`. */
function resolvePlainPath(app: App, path: PlainPath, sourcePath: string): null | { style: ExpectedPath['style']; target: TAbstractFile } {
  const text = decodePlainPath(path);
  const fullPath = join(text) ?? '';
  if (path.kind === 'base-file' || path.kind === 'base-folder') {
    const target = path.kind === 'base-folder' ? app.vault.getFolderByPath(fullPath) : app.vault.getFileByPath(fullPath) ?? app.vault.getFileByPath(`${fullPath}.md`);
    return target && fullPath !== '' ? { style: 'absolute', target } : null;
  }
  const absolute = app.vault.getFileByPath(fullPath);
  const isExplicit = /^\.\.?\//.test(text);
  if (absolute && !isExplicit) {
    return { style: 'absolute', target: absolute };
  }
  const relative = app.vault.getFileByPath(join(dirname(sourcePath), text) ?? '');
  if (relative) {
    return { style: 'relative', target: relative };
  }
  const found = isExplicit ? null : app.metadataCache.getFirstLinkpathDest(text, sourcePath);
  return found?.name.toLowerCase() === basename(text).toLowerCase() ? { style: text.includes('/') ? 'ending' : 'name', target: found } : null;
}
