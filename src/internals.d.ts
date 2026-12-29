// Parts of Obsidian that exist at run time but are missing from its public typings.
import 'obsidian';

declare module 'obsidian' {
  interface App {
    readonly internalPlugins?: { getEnabledPluginById(id: string): unknown };
    readonly plugins: { readonly enabledPlugins: Set<string> };
    readonly setting: { open(): void; openTabById(id: string): void };
  }

  interface FileManager {
    /** Not null while Obsidian runs the callbacks of `runAsyncLinkUpdate`. A call at that time joins them. */
    readonly inProgressUpdates?: null | unknown[];
    /** Runs a callback that renames files, then updates the links to them. Every rename in the app goes through here. */
    runAsyncLinkUpdate(callback: (updates: unknown) => Promise<void>): Promise<void>;
    /** Writes the new links into the notes with `vault.process`. `runAsyncLinkUpdate` calls it after the callbacks. */
    updateAllLinks(updates: unknown): Promise<void>;
  }

  interface MetadataCache {
    /** Calls back when every changed file is indexed. */
    onCleanCache?(callback: () => void): void;
  }

  interface Vault {
    getAbstractFileByPathInsensitive?(path: string): null | TAbstractFile;
    getConfig(key: string): unknown;
  }
}
