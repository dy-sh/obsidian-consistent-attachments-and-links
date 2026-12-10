import type { DataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import type { SettingsRecoveryStore } from '@mnaoumov/obsidian-lib/settings-recovery';

import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { SettingsKeepingDataHandler } from './settings-keeping-data-handler.ts';

interface InnerMock {
  readonly handler: DataHandler;
  readonly saveData: ReturnType<typeof vi.fn<(data: unknown) => Promise<void>>>;
}

function createInner(loaded: unknown, recoveryStore?: null | SettingsRecoveryStore): InnerMock {
  const saveData = vi.fn<(data: unknown) => Promise<void>>(async () => {
    await noopAsync();
  });
  const handler: DataHandler = {
    loadData: async (): Promise<unknown> => {
      await noopAsync();
      return loaded;
    },
    saveData,
    ...(recoveryStore !== undefined && { recoveryStore })
  };
  return { handler, saveData };
}

describe('SettingsKeepingDataHandler', () => {
  it('should return the loaded data unchanged', async () => {
    const loaded = { checkMode: 'vault', isVaultCaretakerSuggestionDeclined: false };
    const handler = new SettingsKeepingDataHandler(createInner(loaded).handler);
    expect(await handler.loadData()).toBe(loaded);
  });

  it('should keep the earlier versions\' keys when the plugin saves its own', async () => {
    const inner = createInner({ checkMode: 'vault', excludePaths: ['Archive'] });
    const handler = new SettingsKeepingDataHandler(inner.handler);
    await handler.loadData();
    await handler.saveData({ isVaultCaretakerSuggestionDeclined: true });
    expect(inner.saveData).toHaveBeenCalledWith({
      checkMode: 'vault',
      excludePaths: ['Archive'],
      isVaultCaretakerSuggestionDeclined: true
    });
  });

  it('should keep a key saved earlier in the session when a later save leaves it out', async () => {
    const inner = createInner({ checkMode: 'vault' });
    const handler = new SettingsKeepingDataHandler(inner.handler);
    await handler.loadData();
    await handler.saveData({ isVaultCaretakerSuggestionDeclined: true });
    await handler.saveData({});
    expect(inner.saveData).toHaveBeenLastCalledWith({ checkMode: 'vault', isVaultCaretakerSuggestionDeclined: true });
  });

  it.each([null, undefined, 'text', ['array']])('should start from no stored keys when the loaded data is %j', async (loaded) => {
    const inner = createInner(loaded);
    const handler = new SettingsKeepingDataHandler(inner.handler);
    await handler.loadData();
    await handler.saveData({ isVaultCaretakerSuggestionDeclined: false });
    expect(inner.saveData).toHaveBeenCalledWith({ isVaultCaretakerSuggestionDeclined: false });
  });

  it('should pass data that is not a record through unchanged', async () => {
    const inner = createInner({ checkMode: 'vault' });
    const handler = new SettingsKeepingDataHandler(inner.handler);
    await handler.loadData();
    await handler.saveData(null);
    expect(inner.saveData).toHaveBeenCalledWith(null);
  });

  it('should expose the inner recovery store', () => {
    const recoveryStore = castTo<SettingsRecoveryStore>({});
    expect(new SettingsKeepingDataHandler(createInner(null, recoveryStore).handler).recoveryStore).toBe(recoveryStore);
  });

  it('should report no recovery store when the inner handler keeps none', () => {
    expect(new SettingsKeepingDataHandler(createInner(null).handler).recoveryStore).toBeNull();
  });
});
