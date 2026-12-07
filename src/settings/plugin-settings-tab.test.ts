import type { PluginSuggestionComponent } from '@mnaoumov/obsidian-lib/components/plugin-suggestion-component';
import type { DataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import type { PluginEventMap } from '@mnaoumov/obsidian-lib/plugin/plugin-event-source';
import type {
  SettingGroup,
  ToggleComponent
} from 'obsidian';

import { SuggestedPluginState } from '@mnaoumov/obsidian-lib/components/plugin-suggestion-component';
import { initI18N } from '@mnaoumov/obsidian-lib/i18n/i18n';
import { ExternalAttachmentLinkMode } from '@mnaoumov/obsidian-lib/misplaced-attachment';
import { SettingEx } from '@mnaoumov/obsidian-lib/setting-ex';
import { AsyncEvents } from '@mnaoumov/typescript-lib/async-events';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  App,
  DropdownComponent as DropdownComponentClass
} from 'obsidian-test-mocks/obsidian';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { Plugin } from '../plugin.ts';

import { translationsMap } from '../i18n/locales/translations-map.ts';
import { PluginSettingsComponent } from './plugin-settings-component.ts';
import { PluginSettingsTab } from './plugin-settings-tab.ts';

interface CreatedTab {
  readonly pluginSettingsComponent: PluginSettingsComponent;
  readonly tab: PluginSettingsTab;
  readonly toggles: ToggleComponent[];
}

class MockDataHandler implements DataHandler {
  public async loadData(): Promise<unknown> {
    await noopAsync();
    return {};
  }

  public async saveData(): Promise<void> {
    await noopAsync();
  }
}

const originalAddToggle = SettingEx.prototype.addToggle;

// What the stubbed suggestion component reports, so a test can put the tab in either state.
let suggestedPluginState: SuggestedPluginState = SuggestedPluginState.NotInstalled;
const renderBanner = vi.fn();
let vaultCaretakerState: SuggestedPluginState = SuggestedPluginState.NotInstalled;
const renderVaultCaretakerBanner = vi.fn();

async function createTab(): Promise<CreatedTab> {
  const app = App.createConfigured__();
  const pluginSettingsComponent = new PluginSettingsComponent({
    dataHandler: new MockDataHandler(),
    pluginEventSource: new AsyncEvents<PluginEventMap>()
  });
  // The component must be loaded before its settings can be edited; the library
  // makes setProperty/editAndSave throw when the component is not loaded.
  await pluginSettingsComponent.loadWithPromises();
  const plugin = strictProxy<Plugin>({ app: app.asOriginalType__() });
  const toggles: ToggleComponent[] = [];
  const addToggleSpy = vi.spyOn(SettingEx.prototype, 'addToggle');
  addToggleSpy.mockImplementation(function capturingAddToggle(this: SettingEx, callback: (toggle: ToggleComponent) => unknown): SettingEx {
    return originalAddToggle.call(this, (toggle: ToggleComponent) => {
      toggles.push(toggle);
      callback(toggle);
    });
  });
  // The banner row asks the suggestion component whether to render, then hands it an element. A stub keeps
  // both out of the community-plugin registry, which the real component reads.
  const tab = new PluginSettingsTab({
    plugin,
    pluginSettingsComponent,
    pluginSuggestionComponent: strictProxy<PluginSuggestionComponent>({
      getSuggestedPluginState: () => suggestedPluginState,
      renderBanner
    }),
    vaultCaretakerSuggestionComponent: strictProxy<PluginSuggestionComponent>({
      getSuggestedPluginState: () => vaultCaretakerState,
      renderBanner: renderVaultCaretakerBanner
    })
  });

  renderRows(tab);
  addToggleSpy.mockRestore();
  return { pluginSettingsComponent, tab, toggles };
}

function getSettingNames(tab: PluginSettingsTab): string[] {
  return tab.getSettingDefinitions().map((definition) => 'name' in definition ? definition.name : '');
}

const VAULT_CARETAKER_BANNER_ROW = 0;
const CUSTOM_ATTACHMENT_LOCATION_BANNER_ROW = 1;

function isBannerVisible(tab: PluginSettingsTab, rowIndex: number): boolean {
  const definition = tab.getSettingDefinitions()[rowIndex];
  if (!definition || !('visible' in definition) || typeof definition.visible !== 'function') {
    throw new TypeError(`Row ${String(rowIndex)} is not a suggestion banner.`);
  }
  return definition.visible();
}

/**
 * Invokes every declared row's `render` callback the way Obsidian does when the tab is opened, so the
 * bindings are still exercised now that the rows are declarative.
 *
 * @param tab - The settings tab.
 */
function renderRows(tab: PluginSettingsTab): void {
  for (const definition of tab.getSettingDefinitions()) {
    if ('render' in definition) {
      definition.render(new SettingEx(tab.containerEl), castTo<SettingGroup>(null));
    }
  }
}

beforeAll(async () => {
  await initI18N(translationsMap);
});

describe('PluginSettingsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    suggestedPluginState = SuggestedPluginState.NotInstalled;
    vaultCaretakerState = SuggestedPluginState.NotInstalled;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should be constructable', async () => {
    const { tab } = await createTab();
    expect(tab).toBeInstanceOf(PluginSettingsTab);
  });

  it('should render all settings', async () => {
    const { tab } = await createTab();
    const names = getSettingNames(tab);
    expect(names).toContain('Consistency report filename');
    expect(names).toContain('Include paths');
    expect(names).toContain('Exclude paths');
    expect(names).toContain('Treat as attachment extensions');
  });

  // `Advanced Rename and Delete Handler` owns these since 4.0.0, so offering them here would be offering to
  // configure a handler this plugin no longer runs.
  it('should not render the rename and delete settings it no longer owns', async () => {
    const { tab } = await createTab();
    const names = getSettingNames(tab);
    expect(names).not.toContain('Move Attachments with Note');
    expect(names).not.toContain('Delete Unused Attachments with Note');
    expect(names).not.toContain('Update links');
    expect(names).not.toContain('Empty folder behavior');
    expect(names).not.toContain('Delete Duplicate Attachments on Note Move');
    expect(names).not.toContain('Update backlink text on note rename');
  });

  // `Custom Attachment Location` owns these since 5.0.0.
  it('should not render the collect settings it no longer owns', async () => {
    const { tab } = await createTab();
    const names = getSettingNames(tab);
    expect(names).not.toContain('Add commands to file menu');
    expect(names).not.toContain('Auto Collect Attachments');
    expect(names).not.toContain('Exclude paths from attachment collecting');
    expect(names).not.toContain('Attachment unit folders');
    expect(names).not.toContain('Collect attachment used by multiple notes mode');
    expect(names).not.toContain('Move attachment to proper folder used by multiple notes mode');
  });

  // The banner has to be a row: Obsidian never calls `display()` once the declarative definitions are
  // non-empty, so a row is the only place it can go.
  // The deprecation banner comes first: it is what every user of this plugin should act on.
  it('should carry the Vault Caretaker banner first and the Custom Attachment Location banner second', async () => {
    const { tab } = await createTab();
    expect(getSettingNames(tab).slice(0, 2)).toStrictEqual(['', '']);
    expect(renderVaultCaretakerBanner).toHaveBeenCalledOnce();
    expect(renderBanner).toHaveBeenCalledOnce();
  });

  it('should show both suggestion banners while the suggested plugins are not enabled', async () => {
    const { tab } = await createTab();
    expect(isBannerVisible(tab, VAULT_CARETAKER_BANNER_ROW)).toBe(true);
    expect(isBannerVisible(tab, CUSTOM_ATTACHMENT_LOCATION_BANNER_ROW)).toBe(true);
  });

  // Nothing to suggest once it is installed and running, so the row takes no space.
  it('should hide the Custom Attachment Location banner once that plugin is enabled', async () => {
    suggestedPluginState = SuggestedPluginState.Enabled;
    const { tab } = await createTab();
    expect(isBannerVisible(tab, CUSTOM_ATTACHMENT_LOCATION_BANNER_ROW)).toBe(false);
    expect(isBannerVisible(tab, VAULT_CARETAKER_BANNER_ROW)).toBe(true);
  });

  it('should hide the Vault Caretaker banner once that plugin is enabled', async () => {
    vaultCaretakerState = SuggestedPluginState.Enabled;
    const { tab } = await createTab();
    expect(isBannerVisible(tab, VAULT_CARETAKER_BANNER_ROW)).toBe(false);
    expect(isBannerVisible(tab, CUSTOM_ATTACHMENT_LOCATION_BANNER_ROW)).toBe(true);
  });

  it('should render the external-attachment settings, with the three modes in order', async () => {
    const addOptionsSpy = vi.spyOn(DropdownComponentClass.prototype, 'addOptions');
    const { tab } = await createTab();
    const names = getSettingNames(tab);
    expect(names).toContain('Links to attachments outside the note\'s folder');
    expect(names).toContain('Shared attachment locations');
    expect(addOptionsSpy).toHaveBeenCalledTimes(1);
    expect(Object.entries(addOptionsSpy.mock.calls[0]?.[0] ?? {})).toStrictEqual([
      [ExternalAttachmentLinkMode.Report, 'Report'],
      [ExternalAttachmentLinkMode.ReportUnowned, 'Report unowned'],
      [ExternalAttachmentLinkMode.Ignore, 'Ignore']
    ]);
  });

  it('should say which Windows vault root is remembered, or that none is yet', async () => {
    const { pluginSettingsComponent, tab } = await createTab();

    function getVaultRootDescription(): string {
      const definition = tab.getSettingDefinitions().find((candidate) => 'name' in candidate && candidate.name === 'Maximum vault root path length');
      return definition && 'desc' in definition && definition.desc instanceof DocumentFragment ? definition.desc.textContent : '';
    }

    expect(getVaultRootDescription()).toContain('No Windows vault root remembered yet');

    await pluginSettingsComponent.editAndSave((settings) => {
      settings.rememberedWindowsVaultRootPathLength = 42;
    });

    expect(getVaultRootDescription()).toContain('Longest Windows vault root remembered: 42 characters.');
  });

  it('should bind its toggles', async () => {
    const { toggles } = await createTab();
    expect(toggles.length).toBeGreaterThan(0);
  });
});
