import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_SETTINGS, isFromVersions4To6, parseSettings, Settings } from '../../src/settings.ts';

describe('settings', () => {
  it('uses the defaults for missing and damaged data', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ emptyFolderBehavior: 'x', excludePaths: 'a', shouldUpdateLinks: 1 })).toEqual(DEFAULT_SETTINGS);
  });

  it('never shares the default lists', () => {
    parseSettings({}).treatAsAttachmentExtensions.push('x');
    expect(DEFAULT_SETTINGS.treatAsAttachmentExtensions).toEqual(['.excalidraw.md']);
  });

  it('picks up the shared folders of versions 5.1 to 5.7', () => {
    const settings = new Settings({ sharedAttachmentPaths: ['_assets/common'] });
    expect(settings.isShared('_assets/common/logo.png')).toBe(true);
    expect(settings.isShared('_assets/other.png')).toBe(false);
  });

  it('reads the names used by versions 1 and 2', () => {
    expect(parseSettings({ deleteEmptyFolders: false, ignoreFiles: ['a\\.md'], ignoreFolders: ['x/'], moveAttachmentsWithNote: true, updateLinks: false })).toMatchObject({
      emptyFolderBehavior: 'Keep',
      excludePaths: ['/a\\.md$/', 'x/'],
      shouldMoveAttachmentsWithNote: true,
      shouldUpdateLinks: false
    });
  });

  it('restores settings set aside by versions 4 to 5, unless newer ones exist', () => {
    const data = parseSettings({
      proposedCollectSettings: { attachmentUnitFolderPaths: ['u'] },
      proposedRenameDeleteSettings: { shouldHandleDeletions: true, shouldHandleRenames: false },
      shouldUpdateLinks: true
    });
    expect(data).toMatchObject({ attachmentUnitFolderPaths: ['u'], shouldDeleteAttachmentsWithNote: true, shouldUpdateLinks: true });
  });

  it('recognizes the data of versions 4 to 6, and only theirs', () => {
    expect(isFromVersions4To6({ proposedRenameDeleteSettings: null })).toBe(true);
    expect(isFromVersions4To6({ isVaultCaretakerSuggestionDeclined: false })).toBe(true);
    expect(isFromVersions4To6({ isVaultCaretakerSuggestionDeclined: false, wasReturnNoticeShown: true })).toBe(false);
    expect(isFromVersions4To6(null)).toBe(false);
    expect(isFromVersions4To6({ hadDangerousSettingsReverted: true, moveAttachmentsWithNote: true })).toBe(false);
    expect(isFromVersions4To6(DEFAULT_SETTINGS)).toBe(false);
  });

  it('tells notes from attachments', () => {
    const settings = new Settings();
    expect(['a.md', 'a.canvas', 'a.excalidraw.md', 'a.png'].map((path) => settings.isNote(path))).toEqual([true, true, false, false]);
  });

  it('applies include and exclude paths, and survives an invalid one', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const settings = new Settings({ excludePaths: ['a/x', '/(/'], includePaths: ['a'] });
    expect(['a/b', 'a/x/c', 'b'].map((path) => settings.isIgnored(path))).toEqual([false, true, true]);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
