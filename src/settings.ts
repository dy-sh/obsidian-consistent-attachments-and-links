import { PathMatcher } from './paths.ts';

export type CollectSharedMode = 'Cancel' | 'Copy' | 'Move' | 'Prompt' | 'Skip';
export type EmptyFolderBehavior = 'Delete' | 'DeleteWithEmptyParents' | 'Keep';
export type MoveSharedMode = 'Cancel' | 'CopyAll' | 'Prompt' | 'Skip';

/** The keys are those of `data.json` since version 3, so settings survive an update. */
export interface SettingsData {
  attachmentUnitFolderPaths: string[];
  collectAttachmentUsedByMultipleNotesMode: CollectSharedMode;
  consistencyReportFile: string;
  emptyFolderBehavior: EmptyFolderBehavior;
  excludePaths: string[];
  excludePathsFromAttachmentCollecting: string[];
  includePaths: string[];
  moveAttachmentToProperFolderUsedByMultipleNotesMode: MoveSharedMode;
  /** Has the name that versions 5.1.0 to 5.7.0 used. */
  sharedAttachmentPaths: string[];
  shouldAddCommandsToFileMenu: boolean;
  shouldAskBeforeDeletingAttachments: boolean;
  shouldChangeNoteBacklinksDisplayText: boolean;
  shouldCollectAttachmentsAutomatically: boolean;
  shouldDeleteAttachmentsWithNote: boolean;
  shouldDeleteExistingFilesWhenMovingNote: boolean;
  shouldMoveAttachmentsWithNote: boolean;
  shouldShowBackupWarning: boolean;
  shouldUpdateLinks: boolean;
  treatAsAttachmentExtensions: string[];
}

export const DEFAULT_SETTINGS: Readonly<SettingsData> = {
  attachmentUnitFolderPaths: [],
  collectAttachmentUsedByMultipleNotesMode: 'Skip',
  consistencyReportFile: 'consistency-report.md',
  emptyFolderBehavior: 'DeleteWithEmptyParents',
  excludePaths: [],
  excludePathsFromAttachmentCollecting: [],
  includePaths: [],
  moveAttachmentToProperFolderUsedByMultipleNotesMode: 'CopyAll',
  sharedAttachmentPaths: [],
  shouldAddCommandsToFileMenu: true,
  shouldAskBeforeDeletingAttachments: false,
  shouldChangeNoteBacklinksDisplayText: true,
  shouldCollectAttachmentsAutomatically: false,
  shouldDeleteAttachmentsWithNote: false,
  shouldDeleteExistingFilesWhenMovingNote: false,
  shouldMoveAttachmentsWithNote: false,
  shouldShowBackupWarning: true,
  shouldUpdateLinks: true,
  treatAsAttachmentExtensions: ['.excalidraw.md']
};

const CHOICES: Partial<Record<keyof SettingsData, readonly string[]>> = {
  collectAttachmentUsedByMultipleNotesMode: ['Cancel', 'Copy', 'Move', 'Prompt', 'Skip'],
  emptyFolderBehavior: ['Delete', 'DeleteWithEmptyParents', 'Keep'],
  moveAttachmentToProperFolderUsedByMultipleNotesMode: ['Cancel', 'CopyAll', 'Prompt', 'Skip']
};

/** Names used by versions 1 and 2. */
const RENAMED_KEYS: Readonly<Record<string, keyof SettingsData>> = {
  autoCollectAttachments: 'shouldCollectAttachmentsAutomatically',
  changeNoteBacklinksAlt: 'shouldChangeNoteBacklinksDisplayText',
  deleteAttachmentsWithNote: 'shouldDeleteAttachmentsWithNote',
  deleteExistFilesWhenMoveNote: 'shouldDeleteExistingFilesWhenMovingNote',
  emptyAttachmentFolderBehavior: 'emptyFolderBehavior',
  moveAttachmentsWithNote: 'shouldMoveAttachmentsWithNote',
  showBackupWarning: 'shouldShowBackupWarning',
  updateLinks: 'shouldUpdateLinks'
};

/** Versions 4.0.0 to 5.7.0 set these aside, under these names, to hand them to other plugins. */
const SET_ASIDE_KEYS: Readonly<Record<string, keyof SettingsData>> = {
  emptyFolderBehavior: 'emptyFolderBehavior',
  shouldDeleteConflictingAttachments: 'shouldDeleteExistingFilesWhenMovingNote',
  shouldHandleDeletions: 'shouldDeleteAttachmentsWithNote',
  shouldHandleRenames: 'shouldUpdateLinks',
  shouldRenameAttachmentFolder: 'shouldMoveAttachmentsWithNote',
  shouldUpdateFileNameAliases: 'shouldChangeNoteBacklinksDisplayText'
};

/** Versions 4.0.0 to 6.0.0 wrote these, and no other version did. */
const KEYS_OF_VERSIONS_4_TO_6: readonly string[] = [
  'isAdvancedRenameAndDeleteHandlerSuggestionDeclined',
  'isCustomAttachmentLocationSuggestionDeclined',
  'isVaultCaretakerSuggestionDeclined',
  'maxVaultRootPathLength',
  'proposedCollectSettings',
  'proposedRenameDeleteSettings',
  'shouldCreateNoteToPreserveOriginalName',
  'sidecarNoteNamePattern'
];

/** Marks in `data.json` that the notice for those versions was shown. Saving the settings drops it together with the old keys. */
export const RETURN_NOTICE_KEY = 'wasReturnNoticeShown';

export class Settings {
  public data: SettingsData;
  private attachmentUnitFolders!: PathMatcher;
  private excluded!: PathMatcher;
  private excludedFromCollecting!: PathMatcher;
  private included!: PathMatcher;
  private shared!: PathMatcher;

  public constructor(saved: unknown = {}) {
    this.data = parseSettings(saved);
    this.refresh();
  }

  /** Call after `data` was edited. */
  public refresh(): void {
    this.attachmentUnitFolders = createMatcher(this.data.attachmentUnitFolderPaths);
    this.excluded = createMatcher(this.data.excludePaths);
    this.excludedFromCollecting = createMatcher(this.data.excludePathsFromAttachmentCollecting);
    this.included = createMatcher(this.data.includePaths);
    this.shared = createMatcher(this.data.sharedAttachmentPaths);
  }

  public isAttachmentUnitFolder(path: string): boolean {
    // The second form is for entries that match only folders, such as `*_files/`.
    return this.attachmentUnitFolders.matches(path) || this.attachmentUnitFolders.matches(`${path}/`);
  }

  public isExcludedFromCollecting(path: string): boolean {
    return this.excluded.matches(path) || this.excludedFromCollecting.matches(path);
  }

  public isIgnored(path: string): boolean {
    return this.excluded.matches(path) || (!this.included.isEmpty && !this.included.matches(path));
  }

  /** Whether the attachment is in a folder for all notes, where it stays whatever happens to the notes that use it. */
  public isShared(path: string): boolean {
    return this.shared.matches(path);
  }

  /** A canvas or Markdown file, unless its extension is listed as an attachment one, as Excalidraw drawings are. */
  public isNote(path: string): boolean {
    const lower = path.toLowerCase();
    return /\.(?:canvas|md)$/.test(lower)
      && !this.data.treatAsAttachmentExtensions.some((extension) => extension && lower.endsWith(extension.toLowerCase()));
  }
}

/** Whether `data.json` was last written by one of the versions 4 to 6, and the user has not been told what changed since. */
export function isFromVersions4To6(saved: unknown): boolean {
  return isRecord(saved) && saved[RETURN_NOTICE_KEY] !== true && KEYS_OF_VERSIONS_4_TO_6.some((key) => key in saved);
}

export function parseSettings(saved: unknown): SettingsData {
  const source = isRecord(saved) ? saved : {};
  const candidates: Record<string, unknown> = {};

  const setAside = source['proposedRenameDeleteSettings'];
  if (isRecord(setAside)) {
    for (const [oldKey, key] of Object.entries(SET_ASIDE_KEYS)) {
      candidates[key] = setAside[oldKey];
    }
  }
  if (isRecord(source['proposedCollectSettings'])) {
    Object.assign(candidates, source['proposedCollectSettings']);
  }
  if (typeof source['deleteEmptyFolders'] === 'boolean') {
    candidates['emptyFolderBehavior'] = source['deleteEmptyFolders'] ? 'DeleteWithEmptyParents' : 'Keep';
  }
  for (const [oldKey, key] of Object.entries(RENAMED_KEYS)) {
    if (source[oldKey] !== undefined) {
      candidates[key] = source[oldKey];
    }
  }
  Object.assign(candidates, source);

  const result: Record<string, unknown> = {};
  for (const [key, defaultValue] of Object.entries(DEFAULT_SETTINGS)) {
    result[key] = getValid(key as keyof SettingsData, candidates[key], defaultValue);
  }
  const data = result as unknown as SettingsData;
  data.excludePaths.push(
    ...getStrings(source['ignoreFiles']).map((regExp) => `/${regExp}$/`),
    ...getStrings(source['ignoreFolders'])
  );
  return data;
}

function createMatcher(entries: readonly string[]): PathMatcher {
  // The settings tab refuses an invalid entry, but `data.json` can hold one. It must not stop the plugin from loading.
  return new PathMatcher(entries.filter((entry) => {
    try {
      return new PathMatcher([entry]);
    } catch {
      console.error(`Consistent Attachments and Links: ignoring the invalid path entry ${entry}`);
      return false;
    }
  }));
}

function getStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function getValid(key: keyof SettingsData, value: unknown, defaultValue: unknown): unknown {
  if (Array.isArray(defaultValue)) {
    return Array.isArray(value) ? getStrings(value) : [...getStrings(defaultValue)];
  }
  if (typeof value !== typeof defaultValue) {
    return defaultValue;
  }
  const choices = CHOICES[key];
  return choices && !choices.includes(value as string) ? defaultValue : value;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
