// Parts of Obsidian that exist at run time but are missing from its public typings.
import 'obsidian';

declare module 'obsidian' {
  interface App {
    readonly plugins: { readonly enabledPlugins: Set<string> };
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
