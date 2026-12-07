import { isTreatedAsAttachment } from '@mnaoumov/obsidian-lib/file-system';
import { ExternalAttachmentLinkMode } from '@mnaoumov/obsidian-lib/misplaced-attachment';
import {
  getCurrentPathCompatibilityPlatform,
  PATH_COMPATIBILITY_PLATFORMS,
  PathCompatibilityPlatform
} from '@mnaoumov/obsidian-lib/path-compatibility';
import { PathSettings } from '@mnaoumov/obsidian-lib/path-settings';
import { normalizePath } from 'obsidian';

import type { MigratableSettings } from '../sibling-plugins/advanced-rename-and-delete-handler.ts';
import type { MigratableCollectSettings } from '../sibling-plugins/custom-attachment-location.ts';

export class PluginSettings {
  public consistencyReportFile = 'consistency-report.md';

  /**
   * What the report does when a note references an attachment outside that note's own attachment folder.
   */
  public externalAttachmentLinkMode = ExternalAttachmentLinkMode.Report;

  /**
   * The file names a folder note is stored under, such as `index.md`.
   *
   * Such a name says nothing about which note it is, so `Fix broken links` identifies a moved folder note by its
   * folder's name too, and matches aliases against the folder's old name.
   */
  public folderNoteFileNames: string[] = [];

  /**
   * What `Fix incompatible paths` replaces each forbidden character with, one replacement per character.
   * Empty deletes it.
   *
   * `-` by default, which is what every earlier version wrote, so an existing vault's next repair names files
   * the way its earlier repairs did.
   */
  public forbiddenCharacterReplacement = '-';

  /**
   * Per-character replacements that take precedence over {@link forbiddenCharacterReplacement}, one
   * `<character>=<replacement>` line each, such as `:= -` or `?=` (which deletes `?`).
   *
   * Empty by default, so an existing vault's next repair names files the way its earlier repairs did.
   */
  public forbiddenCharacterReplacements: string[] = [];

  /**
   * Whether the user has already declined the suggestion to install `Custom Attachment Location`.
   *
   * Only the load-time notice honours it — the settings-tab banner is shown regardless, because a user
   * looking at these settings right now is a fresher signal than an answer they gave earlier.
   */
  public isCustomAttachmentLocationSuggestionDeclined = false;

  /**
   * Whether the user has already declined the suggestion to install `Vault Caretaker`, which replaces this
   * deprecated plugin.
   *
   * Like {@link isCustomAttachmentLocationSuggestionDeclined}, only the load-time notice honours it.
   */
  public isVaultCaretakerSuggestionDeclined = false;

  /**
   * The length, in characters, of the longest vault root path this vault is expected to live under.
   *
   * `0` means the running vault's real root, which is what makes the on-machine check exact with nothing
   * configured. While Windows is checked, `0` uses {@link rememberedWindowsVaultRootPathLength} instead when it is
   * longer, so another device judges Windows' budget against a real Windows root. Any other root of a platform
   * the check is NOT running on is unknowable, so it is stated here rather than guessed; set it to the length of
   * the deepest place this vault is synced to. A value below the real root's length is a warning, never a
   * silent clamp: it means the path budget is smaller than reality and every check is over-strict.
   */
  public maxVaultRootPathLength = 0;

  /**
   * The collect values this plugin used to own, waiting to be offered to `Custom Attachment Location`, which
   * owns attachment collecting from 5.0.0 on. The same one-nullable-object shape as
   * {@link proposedRenameDeleteSettings}, for the same reasons.
   */
  public proposedCollectSettings: MigratableCollectSettings | null = null;

  /**
   * The rename/delete values this plugin used to own, waiting to be offered to `Advanced Rename and Delete
   * Handler`. Non-`null` means an offer is still pending; `null` means there is nothing to offer, which is
   * also what a fresh install has.
   *
   * One nullable object rather than one pending property per setting, so a fresh install can never be told
   * it has a migration waiting and an applied migration is retired with a single write.
   */
  public proposedRenameDeleteSettings: MigratableSettings | null = null;

  /**
   * The length, in characters, of the longest vault root seen on a Windows device, `0` until one is seen.
   *
   * Recorded on every Windows device that loads the plugin and kept in `data.json`, so it syncs: a phone or a Mac
   * judges Windows' path budget against the Windows root rather than its own, which says nothing about Windows.
   * With several Windows machines the longest root wins, because that is the one a path has to fit under. A typed
   * {@link maxVaultRootPathLength} still overrides it. Ported from `File name length limit`'s remembered
   * "Windows vault path length" (MIT).
   */
  public rememberedWindowsVaultRootPathLength = 0;

  /**
   * Whether a repaired item's original name is added to its note's `aliases`, beside the `title` it is written to
   * when the note has none.
   *
   * On by default. A vault whose notes keep their true name in `title` may not want an alias repeating it.
   */
  public shouldAddOriginalNameAsAlias = true;

  /**
   * Whether `Fix incompatible paths` and `Fix broken links` record each run as git commits (`chore: before OP<n>`,
   * then `OP<n>: <summary>`), so `git revert` or `Undo a bulk operation...` undoes it.
   *
   * Off by default, and acting only on desktop for a vault inside a git work tree.
   */
  public shouldCommitBulkOperations = false;

  /**
   * Whether a missing note may be CREATED to hold the original name of a repaired file or folder.
   *
   * Off by default: a folder with no folder note, and an attachment with no sidecar, are reported instead.
   * Nothing appears on disk that the user did not ask for.
   */
  public shouldCreateNoteToPreserveOriginalName = false;

  /*
   * One toggle per platform rather than a list of numbers, because the constraints are not comparable: only
   * Windows' path budget and only ext4's 255-BYTE name limit ever bind, in different units. The current
   * platform starts on so a fresh install reports on the vault in front of it; every other platform is the
   * user saying where else this vault lives.
   */
  public shouldEnsurePathCompatibilityOnAndroid = getCurrentPathCompatibilityPlatform() === PathCompatibilityPlatform.Android;

  /**
   * Enforces every platform's rules at once, whatever the individual toggles say.
   */
  public shouldEnsurePathCompatibilityOnEveryPlatform = false;
  public shouldEnsurePathCompatibilityOnIos = getCurrentPathCompatibilityPlatform() === PathCompatibilityPlatform.Ios;
  public shouldEnsurePathCompatibilityOnLinux = getCurrentPathCompatibilityPlatform() === PathCompatibilityPlatform.Linux;
  public shouldEnsurePathCompatibilityOnMacOs = getCurrentPathCompatibilityPlatform() === PathCompatibilityPlatform.MacOs;
  public shouldEnsurePathCompatibilityOnWindows = getCurrentPathCompatibilityPlatform() === PathCompatibilityPlatform.Windows;

  /**
   * Whether a name stored on disk in a form other than Unicode NFC is reported and, by `Fix incompatible
   * paths`, renamed to NFC.
   *
   * Independent of the platform toggles: the hazard is a vault synced between machines whose tools see the two
   * forms as two names, whichever platforms those are. On by default because such a name never comes from
   * typing in Obsidian, which creates every name in NFC, and the report changes nothing on its own.
   */
  public shouldNormalizeUnicodeNames = true;

  public shouldShowBackupWarning = true;

  /**
   * Whether `Fix broken links` reads the renames in the git history of the repository the vault lives in, on
   * desktop. It is the strongest evidence of where a missing target went, and it costs one `git log` per check.
   */
  public shouldUseGitHistoryForBrokenLinks = true;

  /**
   * Names the sidecar note that carries an attachment's original name.
   *
   * Tokens: `{{fileName}}` (the whole name, extension included), `{{basename}}`, `{{extension}}`. The
   * default `{{fileName}}.md` makes `diagram.png` answer `diagram.png.md`, which cannot collide with a real
   * note the way `{{basename}}.md` can.
   */
  public sidecarNoteNamePattern = '{{fileName}}.md';
  public treatAsAttachmentExtensions: readonly string[] = ['.excalidraw.md'];

  public get excludePaths(): string[] {
    return this._pathSettings.excludePaths;
  }

  public set excludePaths(value: string[]) {
    this._pathSettings.excludePaths = value;
  }

  public get includePaths(): string[] {
    return this._pathSettings.includePaths;
  }

  public set includePaths(value: string[]) {
    this._pathSettings.includePaths = value;
  }

  /**
   * Folders, globs or `/regular expressions/flags` whose names the path compatibility check leaves as they are: it
   * neither reports nor repairs them, while every other check still reads them.
   *
   * For names another tool owns, such as a Calibre library whose `metadata.db` holds each path. `excludePaths`
   * would drop them from the link checks too, and `sharedAttachmentPaths` says where attachments may live, which
   * is a different claim from whose names may not change.
   */
  public get pathCompatibilityExcludePaths(): string[] {
    return this._pathCompatibilityExcludePathSettings.excludePaths;
  }

  public set pathCompatibilityExcludePaths(value: string[]) {
    this._pathCompatibilityExcludePathSettings.excludePaths = value;
  }

  /**
   * Folders, globs or `/regular expressions/flags`, where any note may keep attachments. A reference into one of them is
   * never reported as misplaced.
   */
  public get sharedAttachmentPaths(): string[] {
    return this._sharedAttachmentPathSettings.excludePaths;
  }

  public set sharedAttachmentPaths(value: string[]) {
    this._sharedAttachmentPathSettings.excludePaths = value;
  }

  // Only the EXCLUDE half is used, as for `_sharedAttachmentPathSettings` below.
  private readonly _pathCompatibilityExcludePathSettings = new PathSettings();

  private readonly _pathSettings = new PathSettings();

  // Only the EXCLUDE half is used: it matches nothing while empty, and a plain folder matches itself and
  // everything under it — the shared-location rule, in the same syntax as `Exclude paths`.
  private readonly _sharedAttachmentPathSettings = new PathSettings();

  /**
   * The platforms whose naming rules are currently enforced.
   *
   * @returns The enabled platforms, empty when the feature is off — which is what makes it a no-op rather
   * than a special case anywhere downstream.
   */
  public getPathCompatibilityPlatforms(): PathCompatibilityPlatform[] {
    if (this.shouldEnsurePathCompatibilityOnEveryPlatform) {
      return [...PATH_COMPATIBILITY_PLATFORMS];
    }

    const flags: Record<PathCompatibilityPlatform, boolean> = {
      [PathCompatibilityPlatform.Android]: this.shouldEnsurePathCompatibilityOnAndroid,
      [PathCompatibilityPlatform.Ios]: this.shouldEnsurePathCompatibilityOnIos,
      [PathCompatibilityPlatform.Linux]: this.shouldEnsurePathCompatibilityOnLinux,
      [PathCompatibilityPlatform.MacOs]: this.shouldEnsurePathCompatibilityOnMacOs,
      [PathCompatibilityPlatform.Windows]: this.shouldEnsurePathCompatibilityOnWindows
    };

    return PATH_COMPATIBILITY_PLATFORMS.filter((platform) => flags[platform]);
  }

  /**
   * Whether a path is the consistency report this plugin writes.
   *
   * No walk of notes may judge the report itself. It links every attachment it reports, so a check that read it
   * would report its own lines on the next run, and judge each of those links at the full price of an
   * attachment-path question. On a 37,000-note vault whose report held 3,710 links, that was most of the check.
   *
   * @param path - The vault path to check.
   * @returns `true` when the path is the report.
   */
  public isConsistencyReportPath(path: string): boolean {
    return path === normalizePath(this.consistencyReportFile);
  }

  /**
   * Whether the include/exclude path settings leave a path out.
   *
   * @param path - The path to check.
   * @param isFolder - Whether the path is a folder, so a folder-only glob (one ending in `/`) matches the folder itself.
   * @returns `true` when the path is left out.
   */
  public isPathIgnored(path: string, isFolder = false): boolean {
    return this._pathSettings.isPathIgnored(path, isFolder);
  }

  /**
   * Whether the path compatibility check leaves a path out: either every check does, or `pathCompatibilityExcludePaths`
   * matches it.
   *
   * @param path - The path to check.
   * @param isFolder - Whether the path is a folder, so a folder-only glob (one ending in `/`) matches the folder itself.
   * @returns `true` when the path is left out.
   */
  public isPathIgnoredByPathCompatibility(path: string, isFolder = false): boolean {
    return this.isPathIgnored(path, isFolder) || this._pathCompatibilityExcludePathSettings.isPathIgnored(path, isFolder);
  }

  public isSharedAttachmentPath(path: string): boolean {
    return this._sharedAttachmentPathSettings.isPathIgnored(path);
  }

  public isTreatedAsAttachment(path: string): boolean {
    return isTreatedAsAttachment({
      attachmentExtensions: this.treatAsAttachmentExtensions,
      pathOrFile: path
    });
  }
}
