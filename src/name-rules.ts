import { basename, dirname, splitExtension } from './paths.ts';

/** Linux and Android refuse longer names. A Cyrillic letter takes two bytes, a Chinese one three. */
const MAX_NAME_BYTES = 255;
/** A longer one is not an extension, but the end of a sentence with a dot in it. */
const MAX_EXTENSION_BYTES = 50;
const RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
// eslint-disable-next-line no-control-regex -- Windows forbids control characters.
const FORBIDDEN_CHARACTERS = /[\u0000-\u001F<>:"/\\|?*]+/g;
/** Obsidian cannot link to a name with one of these. */
const LINK_CHARACTERS = /[#^[\]]+/g;

export interface NamedItem {
  /** An item that the user excluded keeps its name, but other items must still not take it. */
  readonly isFixed?: boolean;
  readonly isFile: boolean;
  readonly path: string;
}

export interface NameProblem<T extends NamedItem> {
  /** The item this one is confused with where letter case does not matter, or `null` for a name that is wrong by itself. */
  readonly conflictsWith: null | T;
  readonly item: T;
  readonly newName: string;
}

/** Finds names that some system, sync service or link would refuse or confuse, and a good name for each. */
export function findNameProblems<T extends NamedItem>(items: readonly T[], compoundExtensions: readonly string[] = []): NameProblem<T>[] {
  const folders = new Map<string, T[]>();
  for (const item of items) {
    const folder = dirname(item.path);
    const siblings = folders.get(folder);
    if (siblings) {
      siblings.push(item);
    } else {
      folders.set(folder, [item]);
    }
  }

  const result: NameProblem<T>[] = [];
  for (const siblings of folders.values()) {
    const owners = new Map<string, T>();
    const candidates: { conflictsWith: null | T; item: T }[] = [];
    // An item that keeps its name takes it first, so of two similar names only one has to change.
    const isGood = (item: T): boolean => item.isFixed === true || getPortableName(basename(item.path), item.isFile, compoundExtensions) === basename(item.path);
    const sorted = [...siblings].sort((a, b) => Number(b.isFixed ?? false) - Number(a.isFixed ?? false) || Number(isGood(b)) - Number(isGood(a)) || (a.path < b.path ? -1 : 1));
    for (const item of sorted) {
      const key = getComparableName(basename(item.path));
      const owner = owners.get(key);
      if (!isGood(item)) {
        candidates.push({ conflictsWith: null, item });
      } else if (!owner) {
        owners.set(key, item);
      } else if (!item.isFixed) {
        candidates.push({ conflictsWith: owner, item });
      }
    }

    const taken = new Set(siblings.map((item) => getComparableName(basename(item.path))));
    for (const { conflictsWith, item } of candidates) {
      const name = getPortableName(basename(item.path), item.isFile, compoundExtensions);
      const { extension, stem } = splitName(name, item.isFile, compoundExtensions);
      let newName = name;
      for (let index = 1; taken.has(getComparableName(newName)); index++) {
        newName = fitName(stem, ` ${String(index)}${extension}`);
      }
      taken.add(getComparableName(newName));
      result.push({ conflictsWith, item, newName });
    }
  }
  return result;
}

/** Names on disk that Obsidian takes for one name, so that it shows only one of the files. */
export function findUnicodeTwins(names: readonly string[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const name of names) {
    const key = name.normalize('NFC');
    groups.set(key, [...groups.get(key) ?? [], name]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

/** Returns a name that every system and every link accepts. It is the same name when nothing is wrong with it. */
export function getPortableName(name: string, isFile: boolean, compoundExtensions: readonly string[] = []): string {
  const { extension, stem } = splitName(name, isFile, compoundExtensions);
  const clean = (text: string): string => text.normalize('NFC').replace(FORBIDDEN_CHARACTERS, '-').replace(LINK_CHARACTERS, '-');
  // Windows drops trailing dots and spaces, and reserves some names whatever follows their first dot.
  let result = clean(stem).replace(/^ +/, '');
  const end = clean(extension).replace(/[. ]+$/, '');
  if (end === '') {
    result = result.replace(/[. ]+$/, '');
  }
  if (result === '') {
    result = 'Untitled';
  }
  if (RESERVED_NAME.test(result.split('.')[0]?.trimEnd() ?? '')) {
    result = `_${result}`;
  }
  return fitName(result, end);
}

function splitName(name: string, isFile: boolean, compoundExtensions: readonly string[]): { extension: string; stem: string } {
  const parts = isFile ? splitExtension(name, compoundExtensions) : { extension: '', stem: name };
  return getByteLength(parts.extension) > MAX_EXTENSION_BYTES ? { extension: '', stem: name } : parts;
}

/** Cuts the first part so that the whole name is not too long. */
function fitName(stem: string, end: string): string {
  if (getByteLength(stem + end) <= MAX_NAME_BYTES) {
    return stem + end;
  }
  const maxLength = MAX_NAME_BYTES - getByteLength(end);
  let result = '';
  let length = 0;
  // By whole characters, so that an emoji is not cut in half.
  for (const character of stem) {
    length += getByteLength(character);
    if (length > maxLength) {
      break;
    }
    result += character;
  }
  return result.replace(/[. ]+$/, '') + end;
}

function getByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function getComparableName(name: string): string {
  return name.normalize('NFC').toLowerCase();
}
