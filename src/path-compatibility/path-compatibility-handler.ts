/**
 * @file
 *
 * The vault pass over {@link ./path-compatibility.ts}: finds every file and folder whose path or name is
 * invalid on an enabled platform, reports them, and repairs them on command.
 *
 * Renames go through `renameSafe`, which renames via `app.fileManager.renameFile` — so Obsidian rewrites
 * every link to the file, and `Advanced Rename and Delete Handler` moves its attachments. The reference
 * implementation this came from (`F:\Obsidian\.scripts\src\Invocables\FixLongPaths.ts`) used
 * `app.vault.rename`, which does neither; in a plugin whose subject is link consistency that is not a
 * detail.
 */

import type { AbortSignalComponent } from '@mnaoumov/obsidian-lib/components/abort-signal-component';
import type { BulkOperationCommitComponent } from '@mnaoumov/obsidian-lib/components/bulk-operation-commit-component';
import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type {
  PathCompatibilityMeasurement,
  PathCompatibilityViolation
} from '@mnaoumov/obsidian-lib/path-compatibility';
import type { ResourceLockComponent } from '@mnaoumov/obsidian-lib/resource-lock';
import type {
  App,
  TAbstractFile,
  TFile,
  TFolder
} from 'obsidian';

import {
  addAlias,
  processFrontmatter
} from '@mnaoumov/obsidian-lib/file-manager';
import {
  asFile,
  getFileOrNull,
  getOrCreateFile,
  isFolder,
  isMarkdownFile
} from '@mnaoumov/obsidian-lib/file-system';
import {
  FolderNoteLocation,
  resolveFolderNote,
  resolveFolderNoteConfig
} from '@mnaoumov/obsidian-lib/folder-note';
import { t } from '@mnaoumov/obsidian-lib/i18n/i18n';
import { generateMarkdownLink } from '@mnaoumov/obsidian-lib/link';
import { loop } from '@mnaoumov/obsidian-lib/loop';
import {
  findNameCollisions,
  findPathCompatibilityViolations,
  getCurrentPathCompatibilityPlatform,
  NameCollisionKind,
  PATH_COMPATIBILITY_PLATFORM_LABELS,
  PathCompatibilityPlatform,
  PathCompatibilityViolationType,
  repairName
} from '@mnaoumov/obsidian-lib/path-compatibility';
import {
  getSafeRenamePath,
  renameSafe
} from '@mnaoumov/obsidian-lib/vault';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { getDataAdapterEx } from '@obsidian-typings/obsidian-public-latest/implementations';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';

import {
  countFindings,
  formatReportCallout,
  formatReportHeading
} from '../consistency-check/report-callout.ts';
import { ReportEntryBudget } from '../consistency-check/report-entry-budget.ts';
import {
  applyForbiddenCharacterReplacements,
  parseForbiddenCharacterReplacements
} from './forbidden-character-replacements.ts';
import {
  UnicodeNameNormalizer,
  UnicodeNormalizationOutcome
} from './unicode-name-normalizer.ts';

enum FixOutcome {
  Collision = 'Collision',
  NotNeeded = 'NotNeeded',
  Repaired = 'Repaired',
  Unrepairable = 'Unrepairable'
}

/**
 * One offending file or folder, as the consistency report shows it.
 */
export interface PathCompatibilityEntry {
  /**
   * The path the repair would produce, or `null` when no name survives the repair.
   *
   * Making the read-only check answer this too is what turns the report into a preview of the repair rather
   * than a list of complaints.
   */
  readonly newPath: null | string;

  /**
   * The offending vault-relative path.
   */
  readonly path: string;

  /**
   * Everything wrong with it, across every enabled platform.
   */
  readonly violations: readonly PathCompatibilityViolation[];
}

/**
 * Shows the planned renames and answers which of them to apply.
 *
 * @param params - The entries and the `Always keep` action.
 * @returns The paths of the ticked entries, or `null` when the user cancelled.
 */
export type PathCompatibilityReviewer = (params: PathCompatibilityReviewParams) => Promise<null | ReadonlySet<string>>;

/**
 * What {@link PathCompatibilityHandler.fix} hands the review before it renames anything.
 */
export interface PathCompatibilityReviewParams {
  /**
   * An Obsidian app instance.
   */
  readonly app: App;

  /**
   * Every offending item, in vault order: the same entries the report lists.
   */
  readonly entries: readonly PathCompatibilityEntry[];

  /**
   * Leaves one item out of the check for good, through `pathCompatibilityExcludePaths`, and saves the settings.
   *
   * @param path - The item's vault-relative path.
   */
  readonly keepPath: (path: string) => Promise<void>;
}

/**
 * One offending item found by a walk, with the file object it was found as.
 *
 * The object, not the path, is what the repair later picks the ticked items by: renaming a parent folder changes
 * every path under it, while Obsidian keeps each `TAbstractFile` and updates its `path` in place.
 */
interface FoundEntry {
  readonly entry: PathCompatibilityEntry;
  readonly file: TAbstractFile;
}

interface PathCompatibilityHandlerConstructorParams {
  readonly abortSignalComponent: AbortSignalComponent;
  readonly app: App;
  readonly bulkOperationCommitComponent: BulkOperationCommitComponent;
  readonly pluginNoticeComponent: PluginNoticeComponent;
  readonly pluginSettingsComponent: PluginSettingsComponent;
  readonly resourceLockComponent: null | ResourceLockComponent;
  readonly reviewRepairs: PathCompatibilityReviewer;
}

/**
 * The limits one pass holds every item to: resolved once, then carried through the repair.
 */
interface PathCompatibilityScope {
  readonly forbiddenCharacterReplacement: string;
  readonly forbiddenCharacterReplacements: ReadonlyMap<string, string>;
  readonly maxVaultRootPathLength: number;
  readonly platforms: readonly PathCompatibilityPlatform[];
  readonly shouldNormalizeUnicodeNames: boolean;
}

interface ResolvedName {
  readonly basename: string;
  readonly extension: string;
}

/**
 * The space: every code point below it is a control character, which the report names as `U+XXXX`.
 */
const FIRST_PRINTABLE_CODE_POINT = 0x20;

const HEX_RADIX = 16;

// `U+0000`: the Unicode convention pads to four hex digits.
const CODE_POINT_HEX_DIGITS = 4;

/**
 * What a length violation built by hand without its measurement renders: never produced by
 * `findPathCompatibilityViolations`, which measures every length violation it reports.
 */
const NO_MEASUREMENT: PathCompatibilityMeasurement = { isInBytes: false, length: 0, limit: 0, vaultRootLength: null };

/**
 * A lookup rather than a `switch`: exhaustive over the enum by its own type, with no unreachable `default`
 * clause that no test could ever cover.
 */
const VIOLATION_DESCRIBERS: Record<PathCompatibilityViolationType, (platform: string, violation: PathCompatibilityViolation) => string> = {
  [PathCompatibilityViolationType.ForbiddenCharacter]: (platform, violation) => t(($) => $.pathCompatibility.violation.forbiddenCharacter, { characters: formatCharacters(violation), platform }),
  [PathCompatibilityViolationType.NameCollision]: (platform, violation) =>
    violation.collisionKind === NameCollisionKind.UnicodeForm
      ? t(($) => $.pathCompatibility.violation.nameCollisionUnicodeForm, { names: formatNames(violation) })
      : t(($) => $.pathCompatibility.violation.nameCollisionCase, { names: formatNames(violation), platform }),
  [PathCompatibilityViolationType.NameTooLong]: (platform, violation) => t(($) => $.pathCompatibility.violation.nameTooLong, { ...formatMeasurement(violation), platform }),
  [PathCompatibilityViolationType.ObsidianForbiddenCharacter]: (_platform, violation) => t(($) => $.pathCompatibility.violation.obsidianForbiddenCharacter, { characters: formatCharacters(violation) }),
  [PathCompatibilityViolationType.PathTooLong]: (platform, violation) => t(($) => $.pathCompatibility.violation.pathTooLong, { ...formatMeasurement(violation), platform }),
  [PathCompatibilityViolationType.ReservedName]: (platform) => t(($) => $.pathCompatibility.violation.reservedName, { platform }),
  [PathCompatibilityViolationType.TrailingCharacter]: (platform) => t(($) => $.pathCompatibility.violation.trailingCharacter, { platform }),
  [PathCompatibilityViolationType.UnicodeNotNormalized]: () => t(($) => $.pathCompatibility.violation.unicodeNotNormalized)
};

const UNICODE_NORMALIZATION_OUTCOMES: Record<UnicodeNormalizationOutcome, FixOutcome> = {
  [UnicodeNormalizationOutcome.Collision]: FixOutcome.Collision,
  [UnicodeNormalizationOutcome.Normalized]: FixOutcome.Repaired,
  [UnicodeNormalizationOutcome.NotNeeded]: FixOutcome.NotNeeded
};

/**
 * The `Path compatibility` section of the consistency report.
 */
export class PathCompatibilityCheckResult {
  /**
   * The offending items, in vault order.
   */
  public readonly entries: PathCompatibilityEntry[] = [];

  /**
   * Set when the real vault root is longer than the configured maximum, which makes every path check
   * stricter than reality. A warning rather than a silent clamp.
   */
  public vaultRootWarning: null | string = null;

  public add(entry: PathCompatibilityEntry): void {
    this.entries.push(entry);
  }

  public toString(app: App, reportPath: string): string {
    const title = t(($) => $.pathCompatibility.report.title);
    const warningLine = this.vaultRootWarning === null ? '' : `> [!WARNING]\n> ${this.vaultRootWarning}\n\n`;

    if (this.entries.length === 0) {
      return `# ${title}\n${warningLine}${t(($) => $.pathCompatibility.report.noProblems)}\n\n`;
    }

    const violationCount = countFindings(this.entries.map((entry) => entry.violations));
    let $string = `${formatReportHeading(title, violationCount, this.entries.length, 'items')}\n${warningLine}`;
    const budget = new ReportEntryBudget();

    for (const entry of this.entries) {
      if (!budget.take()) {
        continue;
      }

      const lines = entry.violations.map((violation) => `- ${describeViolation(violation)}`);
      lines.push(`- ${describeRepair(entry)}`);
      $string += formatReportCallout(describeItem(app, entry.path, reportPath), entry.violations.length, lines);
    }

    return `${$string}${budget.describeOmission()}`;
  }
}

export class PathCompatibilityHandler {
  private readonly abortSignalComponent: AbortSignalComponent;
  private readonly app: App;
  private readonly bulkOperationCommitComponent: BulkOperationCommitComponent;
  private readonly pluginNoticeComponent: PluginNoticeComponent;
  private readonly pluginSettingsComponent: PluginSettingsComponent;
  private readonly resourceLockComponent: null | ResourceLockComponent;
  private readonly reviewRepairs: PathCompatibilityReviewer;
  private readonly unicodeNameNormalizer: UnicodeNameNormalizer;

  public constructor(params: PathCompatibilityHandlerConstructorParams) {
    this.abortSignalComponent = params.abortSignalComponent;
    this.app = params.app;
    this.bulkOperationCommitComponent = params.bulkOperationCommitComponent;
    this.pluginNoticeComponent = params.pluginNoticeComponent;
    this.pluginSettingsComponent = params.pluginSettingsComponent;
    this.resourceLockComponent = params.resourceLockComponent;
    this.reviewRepairs = params.reviewRepairs;
    this.unicodeNameNormalizer = new UnicodeNameNormalizer({ app: params.app });
  }

  /**
   * Fills the report section. Changes nothing.
   *
   * @param result - The section to fill.
   */
  public check(result: PathCompatibilityCheckResult): void {
    const scope = this.resolveScope();

    if (scope === null) {
      return;
    }

    if (scope.platforms.length > 0) {
      result.vaultRootWarning = this.buildVaultRootWarning();
    }

    for (const { entry } of this.findEntries(scope)) {
      result.add(entry);
    }
  }

  /**
   * Shows the planned renames, then repairs the items the user left ticked.
   *
   * Nothing is renamed before the review answers. Every repairable item starts ticked, so confirming straight away
   * does what this command did before the review existed.
   */
  public async fix(): Promise<void> {
    const scope = this.resolveScope();

    if (scope === null) {
      this.pluginNoticeComponent.showNotice(t(($) => $.pathCompatibility.notice.noPlatformsEnabled));
      return;
    }

    const vaultRootWarning = scope.platforms.length > 0 ? this.buildVaultRootWarning() : null;

    if (vaultRootWarning !== null) {
      this.pluginNoticeComponent.showNotice(vaultRootWarning);
    }

    const allFoundEntries = this.findEntries(scope);

    // A collision is reported only: which of the names to keep is the user's call, and a rename would pick it.
    const collisionOnlyPaths = allFoundEntries.filter(({ entry }) => isCollisionOnly(entry)).map(({ entry }) => entry.path);
    const foundEntries = allFoundEntries.filter(({ entry }) => !isCollisionOnly(entry));

    if (collisionOnlyPaths.length > 0) {
      this.pluginNoticeComponent.showNotice(
        t(($) => $.pathCompatibility.notice.nameCollisionsLeft, { count: collisionOnlyPaths.length, paths: collisionOnlyPaths.join(', ') })
      );
    }

    if (foundEntries.length === 0) {
      this.pluginNoticeComponent.showNotice(t(($) => $.pathCompatibility.notice.nothingToRepair));
      return;
    }

    const tickedPaths = await this.reviewRepairs({
      app: this.app,
      entries: foundEntries.map(({ entry }) => entry),
      keepPath: async (path) => {
        await this.keepPath(path);
      }
    });

    if (tickedPaths === null) {
      return;
    }

    // Picked by object, before any rename: see `FoundEntry`.
    const tickedFiles = new Set(foundEntries.filter(({ entry }) => tickedPaths.has(entry.path)).map(({ file }) => file));

    if (tickedFiles.size === 0) {
      this.pluginNoticeComponent.showNotice(t(($) => $.pathCompatibility.notice.nothingToRepair));
      return;
    }

    await this.fixFiles(scope, [...tickedFiles]);
  }

  /**
   * Leaves one item out of the path compatibility check for good: `Always keep` in the review.
   *
   * The entry is the path as a plain path (`PathSettings` syntax), so it matches that item and everything inside it,
   * and nothing else. A `*`, `?`, `[` or `\` in the name is escaped, or the entry would be read as a glob, and a name
   * such as `2025[1].pptx` is exactly the kind this check reports.
   *
   * @param path - The item's vault-relative path.
   */
  public async keepPath(path: string): Promise<void> {
    const entry = escapePathSettingsEntry(path);

    await this.pluginSettingsComponent.editAndSave((settings) => {
      if (!settings.pathCompatibilityExcludePaths.includes(entry)) {
        settings.pathCompatibilityExcludePaths = [...settings.pathCompatibilityExcludePaths, entry];
      }
    });
  }

  /**
   * On a Windows device, remembers this vault root's length in the synced settings when it is the longest
   * Windows root seen so far, so every other device judges Windows' path budget against a real Windows root.
   *
   * The longest wins rather than the latest: with several Windows machines, a path has to fit under the
   * deepest of them. Nothing is written when the remembered value already covers this root.
   */
  public async rememberWindowsVaultRoot(): Promise<void> {
    if (getCurrentPathCompatibilityPlatform() !== PathCompatibilityPlatform.Windows) {
      return;
    }

    const real = this.getRealVaultRootPathLength();

    if (real <= this.pluginSettingsComponent.settings.rememberedWindowsVaultRootPathLength) {
      return;
    }

    await this.pluginSettingsComponent.editAndSave((settings) => {
      settings.rememberedWindowsVaultRootPathLength = Math.max(settings.rememberedWindowsVaultRootPathLength, real);
    });
  }

  private buildVaultRootWarning(): null | string {
    const configured = this.pluginSettingsComponent.settings.maxVaultRootPathLength;
    const real = this.getRealVaultRootPathLength();

    return configured === 0 || real <= configured ? null : t(($) => $.pathCompatibility.report.vaultRootWarning, { maxLength: configured, realLength: real });
  }

  private findEntries(scope: PathCompatibilityScope): FoundEntry[] {
    const foundEntries: FoundEntry[] = [];
    const files = this.getSortedAbstractFiles();
    const collisionViolations = this.findNameCollisionViolations(files, scope);

    for (const file of files) {
      const violations = [...this.findViolations(file, scope), ...(collisionViolations.get(file) ?? [])];

      if (violations.length === 0) {
        continue;
      }

      const newName = violations.every((violation) => isNameCollision(violation)) ? null : this.repair(file, scope);
      foundEntries.push({
        entry: {
          newPath: newName === null ? null : joinPath(getParentPath(file), newName),
          path: file.path,
          violations
        },
        file
      });
    }

    return foundEntries;
  }

  /**
   * Finds the entries of each folder that cannot coexist on an enabled platform: names that differ only in letter
   * case, or only in Unicode form.
   *
   * Only here, for the report and the review, never in {@link findViolations}, which the repair re-judges by: a
   * collision is never repaired, because which name wins is the user's call.
   *
   * Judged on the names ON DISK, so a case pair whose one half is stored decomposed is still one group. A pure
   * Unicode-form pair is never two items here: Obsidian keys the vault by the NFC path, so it lists one of them.
   *
   * @param files - Every item of the walk.
   * @param scope - The platforms to judge by.
   * @returns The collision violations of each colliding item.
   */
  private findNameCollisionViolations(files: readonly TAbstractFile[], scope: PathCompatibilityScope): Map<TAbstractFile, PathCompatibilityViolation[]> {
    const folders = new Map<null | TFolder, Map<string, TAbstractFile>>();

    for (const file of files) {
      if (this.pluginSettingsComponent.settings.isPathIgnoredByPathCompatibility(file.path, isFolder(file))) {
        continue;
      }

      let filesByName = folders.get(file.parent);

      if (filesByName === undefined) {
        filesByName = new Map<string, TAbstractFile>();
        folders.set(file.parent, filesByName);
      }

      filesByName.set(this.unicodeNameNormalizer.getStoredName(file), file);
    }

    const violationsByFile = new Map<TAbstractFile, PathCompatibilityViolation[]>();

    for (const filesByName of folders.values()) {
      for (const collision of findNameCollisions({ names: [...filesByName.keys()], platforms: scope.platforms })) {
        for (const name of collision.names) {
          violationsByFile.set(ensureNonNullable(filesByName.get(name)), [...collision.violations]);
        }
      }
    }

    return violationsByFile;
  }

  private findViolations(file: TAbstractFile, scope: PathCompatibilityScope): PathCompatibilityViolation[] {
    if (this.pluginSettingsComponent.settings.isPathIgnoredByPathCompatibility(file.path, isFolder(file))) {
      return [];
    }

    const violations = this.findViolationsAt(file, scope, file.path);

    /*
     * Judged on the name ON DISK, never on `file.path`: Obsidian keys the vault by the NFC path, so `file.path`
     * is NFC whatever the disk holds. And only here, not in `findViolationsAt`, whose other caller re-checks a
     * collision-resolved path that is NFC by construction.
     */
    if (scope.shouldNormalizeUnicodeNames && !this.unicodeNameNormalizer.isNormalized(file)) {
      violations.push({ platform: null, type: PathCompatibilityViolationType.UnicodeNotNormalized });
    }

    return violations;
  }

  private findViolationsAt(file: TAbstractFile, scope: PathCompatibilityScope, path: string): PathCompatibilityViolation[] {
    return findPathCompatibilityViolations({
      isFolder: isFolder(file),
      maxVaultRootPathLength: scope.maxVaultRootPathLength,
      path,
      platforms: scope.platforms
    });
  }

  private async fixFile(file: TAbstractFile, scope: PathCompatibilityScope): Promise<FixOutcome> {
    const violations = this.findViolations(file, scope);

    /*
     * Re-judged, not trusted from the review: repairing a parent folder can shorten a ticked child's path back under
     * its limit, and the settings can change while the review is open.
     */
    if (violations.length === 0) {
      return FixOutcome.NotNeeded;
    }

    /*
     * A name that breaks a platform rule too goes through the vault rename below, which writes the NFC name
     * anyway: `adapter.rename` reads the old name from the entry's `realpath`. Only a name whose ONE problem is
     * its Unicode form needs the on-disk rename, because its vault path does not change at all.
     */
    if (violations.every((violation) => violation.type === PathCompatibilityViolationType.UnicodeNotNormalized)) {
      return UNICODE_NORMALIZATION_OUTCOMES[await this.unicodeNameNormalizer.normalize(file)];
    }

    const newName = this.repair(file, scope);
    return newName === null ? FixOutcome.Unrepairable : await this.renameToName(file, scope, newName);
  }

  private async fixFiles(scope: PathCompatibilityScope, files: TAbstractFile[]): Promise<void> {
    let repairedCount = 0;
    const collidingPaths: string[] = [];
    const unrepairablePaths: string[] = [];

    // One run is one bulk operation, so one revert undoes it. Each `loop()` item refreshes the commit lock's
    // heartbeat on its own.
    await this.bulkOperationCommitComponent.runBulkOperation({
      operation: async () => {
        await loop({
          abortSignal: this.abortSignalComponent.abortSignal,
          buildNoticeMessage: ({ item, iterationString }) => t(($) => $.pathCompatibility.progressBar.message, { iterationString, path: item.path }),
          // Still in ascending path order, so a parent folder is repaired before what is inside it.
          items: files,
          pluginNoticeComponent: this.pluginNoticeComponent,
          processItem: async (file) => {
            const outcome = await this.fixFile(file, scope);

            switch (outcome) {
              case FixOutcome.Collision: {
                collidingPaths.push(file.path);

                break;
              }
              case FixOutcome.Repaired: {
                repairedCount++;

                break;
              }
              case FixOutcome.Unrepairable: {
                unrepairablePaths.push(file.path);

                break;
              }
                // No default
            }
          },
          progressBarTitle: t(($) => $.pathCompatibility.progressBar.title),
          shouldContinueOnError: true,
          shouldShowProgressBar: true
        });
      },
      // The ticked items only, so the commit says what this run was asked to do rather than "the entire vault".
      summary: `Fix ${String(files.length)} incompatible path(s) ticked in the review`
    });

    this.pluginNoticeComponent.showNotice(
      repairedCount === 0
        ? t(($) => $.pathCompatibility.notice.nothingToRepair)
        : t(($) => $.pathCompatibility.notice.repaired, { count: repairedCount })
    );

    if (unrepairablePaths.length > 0) {
      this.pluginNoticeComponent.showNotice(
        t(($) => $.pathCompatibility.notice.unrepairable, { count: unrepairablePaths.length, paths: unrepairablePaths.join(', ') })
      );
    }

    if (collidingPaths.length > 0) {
      this.pluginNoticeComponent.showNotice(
        t(($) => $.pathCompatibility.notice.unicodeCollision, { count: collidingPaths.length, paths: collidingPaths.join(', ') })
      );
    }
  }

  /**
   * Renames an attachment's sidecar note so it keeps matching the pattern that names it.
   *
   * Leaving it behind would create exactly the kind of broken association this plugin exists to prevent —
   * the rename is ours, so the mismatch is ours to fix. Keeping a bundle together in general is `File
   * Bundles`' job, not this plugin's; this is only the sidecar the preservation itself relies on.
   *
   * @param file - The just-renamed file.
   * @param sidecar - The sidecar resolved BEFORE the rename, or `null` when there was none.
   */
  private async followWithSidecar(file: TAbstractFile, sidecar: null | TFile): Promise<void> {
    if (sidecar === null || isFolder(file)) {
      return;
    }

    const newSidecarPath = joinPath(getParentPath(file), this.renderSidecarName(asFile(file)));

    if (newSidecarPath === sidecar.path) {
      return;
    }

    await renameSafe({ app: this.app, newPath: newSidecarPath, oldPathOrAbstractFile: sidecar });
  }

  private getRealVaultRootPathLength(): number {
    return getDataAdapterEx(this.app).basePath.length;
  }

  private getSortedAbstractFiles(): TAbstractFile[] {
    /*
     * Ascending path order puts a parent folder before everything inside it, so shortening the parent is
     * measured by its children rather than duplicated in them. Every consumer re-reads `file.path` per item,
     * because a rename mutates it.
     */
    return this.app.vault.getAllLoadedFiles()
      .filter((file) => !(isFolder(file) && file.isRoot()))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  /**
   * Writes the original name into the note that describes the item: the file itself for a markdown note, the
   * folder note for a folder, the sidecar note for anything else.
   *
   * `title` is written only when the note has none. One it already has is either the note's true name, which
   * the file name may only approximate, or the original name an earlier repair wrote; overwriting either would
   * replace it with a name that is already a step removed from it.
   *
   * @param file - The just-renamed file or folder.
   * @param originalName - The name it had.
   */
  private async preserveOriginalName(file: TAbstractFile, originalName: string): Promise<void> {
    const note = await this.resolvePreservationNote(file);

    if (note === null) {
      return;
    }

    if (this.pluginSettingsComponent.settings.shouldAddOriginalNameAsAlias) {
      await addAlias({
        alias: originalName,
        app: this.app,
        pathOrFile: note,
        resourceLockComponent: this.resourceLockComponent
      });
    }

    await processFrontmatter({
      app: this.app,
      frontmatterFunction: (frontmatter) => {
        const title: unknown = frontmatter['title'];

        // `title:` with no value reads as `null`; it is as empty as a missing key.
        if ((title ?? '') === '') {
          frontmatter['title'] = originalName;
        }
      },
      pathOrFile: note,
      pluginNoticeComponent: this.pluginNoticeComponent,
      resourceLockComponent: this.resourceLockComponent
    });
  }

  private async renameToName(file: TAbstractFile, scope: PathCompatibilityScope, newName: string): Promise<FixOutcome> {
    const newPath = joinPath(getParentPath(file), newName);

    /*
     * `renameSafe` resolves a collision by appending ` 1`, which can push the name back over the very limit
     * it was just brought under. So the resolved path is re-checked, and the candidate shrunk and retried
     * until it converges — the reference implementation never had to handle this because it never resolved
     * collisions at all.
     */
    const safePath = getSafeRenamePath({ app: this.app, newPath, oldPathOrAbstractFile: file });

    if (safePath !== newPath && this.findViolationsAt(file, scope, safePath).length > 0) {
      return await this.retryWithShorterName(file, scope, newName);
    }

    const oldName = file.name;
    const sidecar = this.resolveSidecarNote(file);
    await renameSafe({ app: this.app, newPath, oldPathOrAbstractFile: file });
    await this.followWithSidecar(file, sidecar);
    await this.preserveOriginalName(file, oldName);
    return FixOutcome.Repaired;
  }

  /*
   * Replacer FUNCTIONS, not strings: a file named `a$&b` would otherwise have its `$&` expanded as a
   * backreference, and the sidecar would be looked up under a name no file has.
   */
  private renderSidecarName(file: TFile): string {
    return this.pluginSettingsComponent.settings.sidecarNoteNamePattern
      .replaceAll('{{fileName}}', () => file.name)
      .replaceAll('{{basename}}', () => file.basename)
      .replaceAll('{{extension}}', () => file.extension);
  }

  private repair(file: TAbstractFile, scope: PathCompatibilityScope, basenameOverride?: string): null | string {
    const { basename, extension } = splitName(file);

    // The per-character replacements go first; `repairName` replaces whatever they leave with the fallback.
    return repairName({
      basename: applyForbiddenCharacterReplacements({
        name: basenameOverride ?? basename,
        platforms: scope.platforms,
        replacements: scope.forbiddenCharacterReplacements
      }),
      extension: applyForbiddenCharacterReplacements({ name: extension, platforms: scope.platforms, replacements: scope.forbiddenCharacterReplacements }),
      forbiddenCharacterReplacement: scope.forbiddenCharacterReplacement,
      isFolder: isFolder(file),
      maxVaultRootPathLength: scope.maxVaultRootPathLength,
      parentPath: getParentPath(file),
      platforms: scope.platforms
    });
  }

  private async resolveFolderNoteToCreate(folder: TFolder): Promise<null | TFile> {
    const config = resolveFolderNoteConfig({ app: this.app });

    if (config.location === FolderNoteLocation.None) {
      return null;
    }

    const name = config.resolveName(folder);
    const extension = config.extensions[0];

    if (name.trim() === '' || extension === undefined) {
      return null;
    }

    const folderPath = config.location === FolderNoteLocation.InsideFolder ? folder.path : getParentPath(folder);
    return await getOrCreateFile(this.app, joinPath(folderPath, `${name}.${extension}`));
  }

  /*
   * A typed number wins. Otherwise the real root, or, while Windows is checked, the longest Windows root any
   * device remembered when that is longer: on a phone the real root says nothing about Windows' budget, and on
   * a Windows machine another Windows machine's deeper root is the one a synced path must fit under.
   */
  private resolveMaxVaultRootPathLength(platforms: readonly PathCompatibilityPlatform[]): number {
    const settings = this.pluginSettingsComponent.settings;

    if (settings.maxVaultRootPathLength !== 0) {
      return settings.maxVaultRootPathLength;
    }

    const real = this.getRealVaultRootPathLength();
    return platforms.includes(PathCompatibilityPlatform.Windows) ? Math.max(real, settings.rememberedWindowsVaultRootPathLength) : real;
  }

  /**
   * The note whose frontmatter carries the original name, created only when the user has opted in.
   *
   * @param file - The renamed file or folder.
   * @returns The note, or `null` when there is none and none may be created.
   */
  private async resolvePreservationNote(file: TAbstractFile): Promise<null | TFile> {
    const shouldCreate = this.pluginSettingsComponent.settings.shouldCreateNoteToPreserveOriginalName;

    if (isFolder(file)) {
      const folderNote = resolveFolderNote({ app: this.app, folder: file });

      if (folderNote !== null) {
        return folderNote;
      }

      return shouldCreate ? await this.resolveFolderNoteToCreate(file) : null;
    }

    if (isMarkdownFile(file)) {
      return asFile(file);
    }

    const sidecarPath = joinPath(getParentPath(file), this.renderSidecarName(asFile(file)));
    const sidecar = getFileOrNull({ app: this.app, pathOrFile: sidecarPath });

    if (sidecar !== null) {
      return sidecar;
    }

    return shouldCreate ? await getOrCreateFile(this.app, sidecarPath) : null;
  }

  /**
   * The rules one pass holds every item to.
   *
   * @returns The scope, or `null` when no rule is on, which is the one case with nothing to check.
   */
  private resolveScope(): null | PathCompatibilityScope {
    const settings = this.pluginSettingsComponent.settings;
    const platforms = settings.getPathCompatibilityPlatforms();

    if (platforms.length === 0 && !settings.shouldNormalizeUnicodeNames) {
      return null;
    }

    return {
      forbiddenCharacterReplacement: settings.forbiddenCharacterReplacement,
      forbiddenCharacterReplacements: parseForbiddenCharacterReplacements(settings.forbiddenCharacterReplacements),
      maxVaultRootPathLength: this.resolveMaxVaultRootPathLength(platforms),
      platforms,
      shouldNormalizeUnicodeNames: settings.shouldNormalizeUnicodeNames
    };
  }

  private resolveSidecarNote(file: TAbstractFile): null | TFile {
    if (isFolder(file) || isMarkdownFile(file)) {
      return null;
    }

    return getFileOrNull({
      app: this.app,
      pathOrFile: joinPath(getParentPath(file), this.renderSidecarName(asFile(file)))
    });
  }

  /**
   * Retries a repair against a name one code point shorter, which is the only lever left once a collision
   * suffix has pushed the repaired name back over a limit.
   *
   * Terminates because the basename it feeds back is strictly shorter every time.
   *
   * @param file - The file being repaired.
   * @param scope - The limits it is being held to.
   * @param newName - The name the last attempt produced.
   * @returns The outcome.
   */
  private async retryWithShorterName(file: TAbstractFile, scope: PathCompatibilityScope, newName: string): Promise<FixOutcome> {
    const { basename } = splitName(file, newName);
    // eslint-disable-next-line @typescript-eslint/no-misused-spread -- Code points are exactly the unit wanted: cutting by UTF-16 unit would split a surrogate pair.
    const codePoints = [...basename];
    codePoints.pop();
    const shorterName = codePoints.length === 0 ? null : this.repair(file, scope, codePoints.join(''));

    return shorterName === null ? FixOutcome.Unrepairable : await this.renameToName(file, scope, shorterName);
  }
}

/**
 * What the repair would do with an entry, the way the report shows it.
 *
 * @param entry - The entry.
 * @returns The sentence.
 */
export function describeRepair(entry: PathCompatibilityEntry): string {
  if (isCollisionOnly(entry)) {
    return t(($) => $.pathCompatibility.report.leftToUser);
  }

  return entry.newPath === null
    ? t(($) => $.pathCompatibility.report.cannotRepair)
    : t(($) => $.pathCompatibility.report.wouldBecome, { newPath: entry.newPath });
}

/**
 * One violation as a sentence, the way the report and the review both show it.
 *
 * @param violation - The violation.
 * @returns The sentence.
 */
export function describeViolation(violation: PathCompatibilityViolation): string {
  const platform = violation.platform === null ? '' : PATH_COMPATIBILITY_PLATFORM_LABELS[violation.platform];
  return VIOLATION_DESCRIBERS[violation.type](platform, violation);
}

/**
 * Writes a vault path as a `PathSettings` plain-path entry, escaping the characters that would make it a glob.
 *
 * @param path - The vault-relative path.
 * @returns The entry.
 */
export function escapePathSettingsEntry(path: string): string {
  return path.replaceAll(/[*?[\\]/g, (char) => `\\${char}`);
}

/**
 * Whether an entry's only problem is a name collision, which the repair leaves to the user.
 *
 * @param entry - The entry.
 * @returns Whether it is.
 */
export function isCollisionOnly(entry: PathCompatibilityEntry): boolean {
  return entry.violations.length > 0 && entry.violations.every((violation) => isNameCollision(violation));
}

function describeItem(app: App, path: string, reportPath: string): string {
  const file = getFileOrNull({ app, pathOrFile: path });

  // A folder has no link form, so every item is also shown as a path — the link is an addition, not a
  // replacement.
  const link = file === null ? '' : `${generateMarkdownLink({ app, sourcePathOrFile: reportPath, targetPathOrFile: file })} `;
  return `${link}\`${path}\``;
}

/*
 * In backticks, so the report shows `[` rather than starting a link with it. A control character has no
 * visible form, so it is named by its code point instead.
 */
function formatCharacters(violation: PathCompatibilityViolation): string {
  return (violation.characters ?? []).map((char) => {
    // A match is never empty, so it always has a first code point.
    const codePoint = ensureNonNullable(char.codePointAt(0));
    return codePoint < FIRST_PRINTABLE_CODE_POINT
      ? `U+${codePoint.toString(HEX_RADIX).toUpperCase().padStart(CODE_POINT_HEX_DIGITS, '0')}`
      : `\`${char}\``;
  }).join(', ');
}

function formatMeasurement(violation: PathCompatibilityViolation): Record<'length' | 'limit' | 'unit' | 'vaultRootLength', number | string> {
  const measurement = violation.measurement ?? NO_MEASUREMENT;
  const bytes = t(($) => $.pathCompatibility.violation.bytes);
  const characters = t(($) => $.pathCompatibility.violation.characters);

  return {
    length: measurement.length,
    limit: measurement.limit,
    unit: measurement.isInBytes ? bytes : characters,
    vaultRootLength: measurement.vaultRootLength ?? 0
  };
}

function formatNames(violation: PathCompatibilityViolation): string {
  return (violation.collidingNames ?? []).map((name) => `\`${name}\``).join(', ');
}

function getParentPath(file: TAbstractFile): string {
  return file.parent === null || file.parent.isRoot() ? '' : file.parent.path;
}

function isNameCollision(violation: PathCompatibilityViolation): boolean {
  return violation.type === PathCompatibilityViolationType.NameCollision;
}

function joinPath(parentPath: string, name: string): string {
  return parentPath === '' ? name : `${parentPath}/${name}`;
}

function splitName(file: TAbstractFile, name?: string): ResolvedName {
  if (isFolder(file)) {
    return { basename: name ?? file.name, extension: '' };
  }

  const asFile2 = asFile(file);

  if (name === undefined) {
    return { basename: asFile2.basename, extension: asFile2.extension };
  }

  const dotIndex = name.lastIndexOf('.');
  return dotIndex <= 0 ? { basename: name, extension: '' } : { basename: name.slice(0, dotIndex), extension: name.slice(dotIndex + 1) };
}
