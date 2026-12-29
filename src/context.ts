import type { App, TAbstractFile, TFile } from 'obsidian';

import { Notice } from 'obsidian';

import type { CanvasContent, NoteMentions } from './attachments.ts';

import type { Settings } from './settings.ts';

import { sleep } from './links.ts';
import { isInFolder } from './paths.ts';

const BUSY_RETRY_COUNT = 15;
const BUSY_RETRY_DELAY = 200;
const PROGRESS_DELAY = 500;
/** Obsidian must stay usable during long work. */
const YIELD_INTERVAL = 50;
/** Obsidian tells about a deletion a moment after it. */
const DELETION_MEMORY = 60_000;

/** Windows refuses to move a file while another program, such as an antivirus or a sync client, reads it. */
export async function retryWhileBusy(action: () => Promise<unknown>): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await action();
      return;
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? error.code : null;
      if (attempt >= BUSY_RETRY_COUNT || (code !== 'EBUSY' && code !== 'EPERM' && code !== 'EACCES')) {
        throw error;
      }
      await sleep(BUSY_RETRY_DELAY);
    }
  }
}

/** What every feature needs: the app, the settings, a queue, and Obsidian's own way to move a file. */
export class Context {
  public readonly app: App;
  /** Attachments that automatic collecting has put in place, with the note they were collected for. */
  public readonly collectedAutomatically = new WeakMap<TFile, TFile>();
  /** The names of files that were deleted since the start. A link to one of them may now lead to a namesake. */
  public readonly deletedNames = new Set<string>();
  /** Files and folders that were deleted in this Obsidian, and when. Other deletions come from a sync, which deletes a note also when it was moved. */
  private readonly deletedHere = new Map<string, number>();
  /** The parts of notes that may name files without links. */
  public readonly mentions = new WeakMap<TFile, NoteMentions>();
  /** Canvases that were read, by the time and size of the file. */
  public readonly canvases = new WeakMap<TFile, { readonly content: CanvasContent; readonly mtime: number; readonly size: number }>();
  public isAskingAboutDeletions = false;
  public isUnloaded = false;
  /** Attachments of deleted notes that the user has not been asked about yet. */
  public readonly undecidedAttachments = new Set<TFile>();
  public settings: Settings;
  /** Above zero while files are moved for the user, when Obsidian must update links without asking. */
  public silentUpdateCount = 0;
  private lastTask: Promise<unknown> = Promise.resolve();
  private readonly rename: (file: TAbstractFile, newPath: string) => Promise<void>;
  private readonly runAsyncLinkUpdate: App['fileManager']['runAsyncLinkUpdate'];

  public constructor(app: App, settings: Settings) {
    this.app = app;
    this.settings = settings;
    // Taken before the plugin wraps them, so its own moves are not handled as moves of the user.
    this.rename = app.vault.rename.bind(app.vault);
    this.runAsyncLinkUpdate = app.fileManager.runAsyncLinkUpdate.bind(app.fileManager);
  }

  /**
   * Runs tasks one after another, each on an index that is up to date.
   * Every rename goes through here too. Obsidian updates links by their remembered positions without looking at the text,
   * so an edit of the same note in the middle of its work would garble the note.
   */
  public enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.lastTask.then(() => this.waitForIndex()).then(task);
    this.lastTask = result.catch((error: unknown) => {
      console.error('Consistent Attachments and Links:', error);
    });
    return result;
  }

  /** Runs a command: reports an error to the user instead of failing silently. */
  public runCommand(task: () => Promise<void>): void {
    this.enqueue(task).catch((error: unknown) => {
      new Notice(`Consistent Attachments and Links: the command failed. ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  /** Moves a file the way Obsidian does, links included, without asking about them. */
  public async move(file: TAbstractFile, newPath: string): Promise<void> {
    await this.withSilentUpdate(() => this.runAsyncLinkUpdate(() => retryWhileBusy(() => this.rename(file, newPath))));
  }

  /** Deletes a file or a folder the way the user has set in Obsidian. */
  public async trash(file: TAbstractFile): Promise<void> {
    await retryWhileBusy(() => this.app.fileManager.trashFile(file));
  }

  public rememberDeletion(path: string): void {
    for (const [other, time] of this.deletedHere) {
      if (Date.now() - time > DELETION_MEMORY) {
        this.deletedHere.delete(other);
      }
    }
    this.deletedHere.set(path, Date.now());
  }

  /** Whether the file was deleted in this Obsidian a moment ago, alone or with its folder. */
  public isDeletedHere(path: string): boolean {
    return [...this.deletedHere].some(([deleted, time]) => Date.now() - time <= DELETION_MEMORY && (path === deleted || isInFolder(path, deleted)));
  }

  public async withSilentUpdate(action: () => Promise<void>): Promise<void> {
    this.silentUpdateCount++;
    try {
      await action();
    } finally {
      this.silentUpdateCount--;
    }
  }

  /** Handles items one by one with a progress notice. One failing item does not stop the others. */
  public async forEach<T>(title: string, items: readonly T[], handle: (item: T) => Promise<void>): Promise<void> {
    const start = Date.now();
    let notice: Notice | null = null;
    let failedCount = 0;
    let lastYield = start;
    for (const [index, item] of items.entries()) {
      if (this.isUnloaded) {
        break;
      }
      if (Date.now() - start > PROGRESS_DELAY) {
        const message = `${title} ${String(index + 1)} / ${String(items.length)}`;
        notice ??= new Notice(message, 0);
        notice.setMessage(message);
      }
      if (Date.now() - lastYield > YIELD_INTERVAL) {
        await sleep(0);
        lastYield = Date.now();
      }
      try {
        await handle(item);
      } catch (error) {
        failedCount++;
        console.error('Consistent Attachments and Links:', item, error);
      }
    }
    notice?.hide();
    if (failedCount > 0) {
      new Notice(`${title} ${String(failedCount)} failed. See the developer console for details.`);
    }
  }

  /** Waits until Obsidian has indexed every changed note. */
  public async waitForIndex(): Promise<void> {
    const { metadataCache } = this.app;
    await new Promise<void>((resolve) => {
      if (metadataCache.onCleanCache) {
        metadataCache.onCleanCache(resolve);
      } else {
        resolve();
      }
    });
  }
}
