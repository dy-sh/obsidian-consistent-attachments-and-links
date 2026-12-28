import type { DataHandler } from 'obsidian-dev-utils/obsidian/data-handler';
import type { PluginEventSource } from 'obsidian-dev-utils/obsidian/plugin/plugin-event-source';
import type { MaybeReturn } from 'obsidian-dev-utils/type';

import { PluginSettingsComponentBase } from 'obsidian-dev-utils/obsidian/components/plugin-settings-component';
import { EmptyFolderBehavior } from 'obsidian-dev-utils/obsidian/components/rename-delete-handler-component';
import { isValidRegExp } from 'obsidian-dev-utils/reg-exp';

import { PluginSettings } from './plugin-settings.ts';

interface PluginSettingsComponentConstructorParams {
  readonly dataHandler: DataHandler;
  readonly pluginEventSource: PluginEventSource;
}

type ProposedCollectSettings = Partial<
  Pick<
    PluginSettings,
    | 'attachmentUnitFolderPaths'
    | 'collectAttachmentUsedByMultipleNotesMode'
    | 'excludePathsFromAttachmentCollecting'
    | 'moveAttachmentToProperFolderUsedByMultipleNotesMode'
    | 'shouldCollectAttachmentsAutomatically'
  >
>;

interface ProposedRenameDeleteSettings {
  readonly emptyFolderBehavior?: EmptyFolderBehavior;
  readonly shouldDeleteConflictingAttachments?: boolean;
  readonly shouldHandleDeletions?: boolean;
  readonly shouldHandleRenames?: boolean;
  readonly shouldRenameAttachmentFolder?: boolean;
  readonly shouldUpdateFileNameAliases?: boolean;
}

class LegacySettings {
  public autoCollectAttachments = false;
  public changeNoteBacklinksAlt = false;
  // eslint-disable-next-line unicorn/no-non-function-verb-prefix -- A legacy persisted settings key; renaming it would break migration from every existing data.json.
  public deleteAttachmentsWithNote = false;
  // eslint-disable-next-line unicorn/no-non-function-verb-prefix -- A legacy persisted settings key; renaming it would break migration from every existing data.json.
  public deleteEmptyFolders = false;
  // eslint-disable-next-line unicorn/no-non-function-verb-prefix -- A legacy persisted settings key; renaming it would break migration from every existing data.json.
  public deleteExistFilesWhenMoveNote = false;
  public emptyAttachmentFolderBehavior = EmptyFolderBehavior.DeleteWithEmptyParents;
  public ignoreFiles: string[] = [];
  public ignoreFolders: string[] = [];
  public moveAttachmentsWithNote = false;
  // Versions 4.0.0 to 5.7.0 set these aside to hand them over to other plugins.
  public proposedCollectSettings: null | ProposedCollectSettings = null;
  public proposedRenameDeleteSettings: null | ProposedRenameDeleteSettings = null;
  public showBackupWarning = false;
  public updateLinks = false;
}

export class PluginSettingsComponent extends PluginSettingsComponentBase<PluginSettings> {
  public constructor(params: PluginSettingsComponentConstructorParams) {
    super({
      ...params,
      pluginSettingsClass: PluginSettings
    });
  }

  protected override registerLegacySettingsConverters(): void {
    this.registerLegacySettingsConverter(LegacySettings, (legacySettings) => {
      const excludePaths = legacySettings.excludePaths ?? [];

      if (legacySettings.ignoreFiles) {
        for (const ignoreFileRegExpString of legacySettings.ignoreFiles) {
          excludePaths.push(`/${ignoreFileRegExpString}$/`);
        }
      }

      if (legacySettings.ignoreFolders) {
        for (const ignoreFolder of legacySettings.ignoreFolders) {
          excludePaths.push(ignoreFolder);
        }
      }

      if (excludePaths.length > 0) {
        legacySettings.excludePaths = excludePaths;
      }

      if (legacySettings.deleteEmptyFolders !== undefined) {
        legacySettings.emptyFolderBehavior = legacySettings.deleteEmptyFolders
          ? EmptyFolderBehavior.DeleteWithEmptyParents
          : EmptyFolderBehavior.Keep;
      }

      if (legacySettings.emptyAttachmentFolderBehavior !== undefined) {
        legacySettings.emptyFolderBehavior = legacySettings.emptyAttachmentFolderBehavior;
      }

      if (legacySettings.autoCollectAttachments !== undefined) {
        legacySettings.shouldCollectAttachmentsAutomatically = legacySettings.autoCollectAttachments;
      }

      if (legacySettings.changeNoteBacklinksAlt !== undefined) {
        legacySettings.shouldChangeNoteBacklinksDisplayText = legacySettings.changeNoteBacklinksAlt;
      }

      if (legacySettings.deleteAttachmentsWithNote !== undefined) {
        legacySettings.shouldDeleteAttachmentsWithNote = legacySettings.deleteAttachmentsWithNote;
      }

      if (legacySettings.deleteExistFilesWhenMoveNote !== undefined) {
        legacySettings.shouldDeleteExistingFilesWhenMovingNote = legacySettings.deleteExistFilesWhenMoveNote;
      }

      if (legacySettings.moveAttachmentsWithNote !== undefined) {
        legacySettings.shouldMoveAttachmentsWithNote = legacySettings.moveAttachmentsWithNote;
      }

      if (legacySettings.showBackupWarning !== undefined) {
        legacySettings.shouldShowBackupWarning = legacySettings.showBackupWarning;
      }

      if (legacySettings.updateLinks !== undefined) {
        legacySettings.shouldUpdateLinks = legacySettings.updateLinks;
      }

      restoreProposedSettings(legacySettings);
    });
  }

  protected override registerValidators(): void {
    super.registerValidators();
    this.registerValidator('includePaths', pathsValidator);
    this.registerValidator('excludePaths', pathsValidator);
  }
}

function pathsValidator(paths: string[]): MaybeReturn<string> {
  for (const path of paths) {
    if (!(path.startsWith('/') && path.endsWith('/'))) {
      continue;
    }

    const regExp = path.slice(1, -1);
    if (!isValidRegExp(regExp)) {
      return `Invalid regular expression ${path}`;
    }
  }
}

/**
 * Restores the settings versions 4.0.0 to 5.7.0 set aside for other plugins. A key the record still carries wins.
 *
 * @param legacySettings - The saved record, mid-conversion.
 */
function restoreProposedSettings(legacySettings: Partial<LegacySettings> & Partial<PluginSettings>): void {
  const renameDelete = legacySettings.proposedRenameDeleteSettings ?? {};
  const restored: Partial<PluginSettings> = {
    ...legacySettings.proposedCollectSettings,
    ...(renameDelete.emptyFolderBehavior !== undefined && { emptyFolderBehavior: renameDelete.emptyFolderBehavior }),
    ...(renameDelete.shouldDeleteConflictingAttachments !== undefined && { shouldDeleteExistingFilesWhenMovingNote: renameDelete.shouldDeleteConflictingAttachments }),
    ...(renameDelete.shouldHandleDeletions !== undefined && { shouldDeleteAttachmentsWithNote: renameDelete.shouldHandleDeletions }),
    ...(renameDelete.shouldHandleRenames !== undefined && { shouldUpdateLinks: renameDelete.shouldHandleRenames }),
    ...(renameDelete.shouldRenameAttachmentFolder !== undefined && { shouldMoveAttachmentsWithNote: renameDelete.shouldRenameAttachmentFolder }),
    ...(renameDelete.shouldUpdateFileNameAliases !== undefined && { shouldChangeNoteBacklinksDisplayText: renameDelete.shouldUpdateFileNameAliases })
  };
  const saved = { ...legacySettings };
  Object.assign(legacySettings, restored, saved);
}
