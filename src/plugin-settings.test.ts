import {
  describe,
  expect,
  it
} from 'vitest';

import { PluginSettings } from './plugin-settings.ts';

describe('PluginSettings', () => {
  it('should have isVaultCaretakerSuggestionDeclined default to false', () => {
    const settings = new PluginSettings();
    expect(settings.isVaultCaretakerSuggestionDeclined).toBe(false);
  });
});
