/* eslint-disable @typescript-eslint/no-extraneous-class, @typescript-eslint/no-useless-constructor -- Test mocks require empty constructors and constructor-only classes. */
import type { PluginDependency } from '@mnaoumov/obsidian-lib/components/plugin-gate-component';
import type { TranslationsMap } from '@mnaoumov/obsidian-lib/i18n/i18n';
/* eslint-disable perfectionist/sort-named-imports -- dprint orders these members by their ORIGINAL name (`Plugin` before `PluginManifest`) while perfectionist orders them by the LOCAL alias (`PluginManifest` before `PluginOriginal`). For an aliased import the two orders conflict, and satisfying one re-breaks the other. */
import type {
  App as AppOriginal,
  Command,
  Plugin as PluginOriginal,
  PluginManifest
} from 'obsidian';
/* eslint-enable perfectionist/sort-named-imports -- Only the aliased import above is exempt. */

import { ObsidianLibrary } from '@mnaoumov/obsidian-lib/library';
import { getObsidianLibState } from '@mnaoumov/obsidian-lib/obsidian-lib-state';
import { publishPluginApi } from '@mnaoumov/obsidian-lib/plugin/plugin-api';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { Library } from '@mnaoumov/typescript-lib/library';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { waitForAllAsyncOperations } from '@mnaoumov/typescript-test-toolkit/async-operation-tracking';
import { Component } from 'obsidian';
import {
  App,
  WorkspaceLeaf
} from 'obsidian-test-mocks/obsidian';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { MigratableSettings } from './sibling-plugins/advanced-rename-and-delete-handler.ts';
import type { MigratableCollectSettings } from './sibling-plugins/custom-attachment-location.ts';

import { BrokenLinksView } from './broken-links/broken-links-view.ts';

interface AppGlobal {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Tests replace the app binding during setup and restore it during teardown.
  app: AppOriginal;
}

interface CommandsHolder {
  readonly commands__: Map<string, Command>;
}

interface EventRef {
  readonly id: string;
}

// `getPluginDependencies` is protected on the base, so a test reads it through a probe.
interface PluginDependenciesProbe {
  readonly getPluginDependencies: () => PluginDependency[];
}

interface PluginPrivate {
  readonly createTranslationsMap: () => TranslationsMap;
}

interface PluginSuggestionComponentParams {
  readonly isSuggestionDeclined: (this: void) => boolean;
  readonly reason: DocumentFragment | string;
  readonly setSuggestionDeclined: (this: void, isDeclined: boolean) => Promise<void>;
  readonly suggestedPluginId: string;
  readonly suggestedPluginName: string;
}

interface SettingsMigrationComponentParams {
  readonly apiVersionRange: string;
  readonly getProposedSettings: (this: void) => MigratableCollectSettings | MigratableSettings | null;
  readonly providerPluginId: string;
  readonly retireProposedSettings: (this: void) => Promise<void>;
  readonly sourcePluginId: string;
}

interface SettingTabsHolder {
  readonly settingTabs__: unknown[];
}

const STRICT_PROXY_TARGET_SYMBOL = Symbol.for('strictProxyTarget');

// --- Hoisted shared state ---

const hoisted = vi.hoisted(() => {
  const mockSettings = {
    isCustomAttachmentLocationSuggestionDeclined: false,
    isPathIgnored: vi.fn((): boolean => false),
    isVaultCaretakerSuggestionDeclined: false,
    proposedCollectSettings: null as MigratableCollectSettings | null,
    proposedRenameDeleteSettings: null as MigratableSettings | null
  };
  return {
    // Shared rather than a per-instance class field, so a test can assert that a write went through
    // `editAndSave` without having to reach the component instance the plugin built.
    editAndSave: vi.fn(async (settingsEditor: (settings: unknown) => void): Promise<void> => {
      settingsEditor(mockSettings);
      // eslint-disable-next-line typescript-dev-toolkit/prefer-noop-async -- a hoisted factory cannot reach a top-level import.
      await Promise.resolve();
    }),
    mockSettings
  };
});

// --- Mocks for the plugin's OWN sibling modules (allowed: not the @mnaoumov libraries / obsidian-test-mocks) ---

vi.mock('./consistency-check/links-handler.ts', () => ({
  LinksHandler: class {
    public constructor(_params: unknown) {
      // No-op.
    }
  }
}));

vi.mock('./consistency-check/consistent-attachments-and-links-component.ts', () => ({
  // Extends the real obsidian-test-mocks Component so the real addChild lifecycle can load it.
  ConsistentAttachmentsAndLinksComponent: class extends Component {
    public constructor(_params: unknown) {
      super();
    }
  }
}));

vi.mock('./settings/plugin-settings-component.ts', () => ({
  // Extends the real obsidian-test-mocks Component so the real addChild lifecycle can load it.
  PluginSettingsComponent: class extends Component {
    public editAndSave = hoisted.editAndSave;

    public on = vi.fn(($event: string): EventRef => ({ id: `${$event}-ref` }));

    public settings = hoisted.mockSettings;

    public whenLoadedFromFile = vi.fn(async (): Promise<void> => {
      await noopAsync();
    });

    public constructor(_params: unknown) {
      super();
    }
  }
}));

vi.mock('./settings/plugin-settings-tab.ts', () => ({
  PluginSettingsTab: class {
    public constructor(_params: unknown) {
      // No-op.
    }
  }
}));

// The same treatment for the obsidian-lib settings-migration component. What is this plugin's own is the pair
// of closures it hands over — which pending values are offered, and how the retirement is persisted — so
// they are captured and invoked directly. The offer-and-retire dance around them belongs to obsidian-lib and is
// tested there.
const { settingsMigrationStub } = vi.hoisted(() => ({
  settingsMigrationStub: vi.fn<(params: SettingsMigrationComponentParams) => object>()
}));

vi.mock('@mnaoumov/obsidian-lib/components/settings-migration-component', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mnaoumov/obsidian-lib/components/settings-migration-component')>();
  // eslint-disable-next-line prefer-arrow-callback -- a vi.fn used with `new` must be a non-arrow function returning a fresh real Component.
  settingsMigrationStub.mockImplementation(function NamedStub() {
    return new Component();
  });
  return {
    ...actual,
    SettingsMigrationComponent: settingsMigrationStub
  };
});

// And for the suggestion component: its notice and banner are obsidian-lib's and tested there. What is this
// plugin's own is when it counts as declined, and how a decline is persisted.
const { pluginSuggestionStub } = vi.hoisted(() => ({
  pluginSuggestionStub: vi.fn<(params: PluginSuggestionComponentParams) => object>()
}));

vi.mock('@mnaoumov/obsidian-lib/components/plugin-suggestion-component', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mnaoumov/obsidian-lib/components/plugin-suggestion-component')>();
  // eslint-disable-next-line prefer-arrow-callback -- a vi.fn used with `new` must be a non-arrow function returning a fresh real Component.
  pluginSuggestionStub.mockImplementation(function NamedStub() {
    return new Component();
  });
  return {
    ...actual,
    PluginSuggestionComponent: pluginSuggestionStub
  };
});

// --- Command handler mocks (the plugin's own modules) ---

let nextCommandHandlerIndex = 0;

const { CommandHandlerMock } = vi.hoisted(() => ({
  CommandHandlerMock: class {
    public constructor(_params: unknown) {
      // No-op command handler mock.
    }

    public buildCommand(): Command {
      nextCommandHandlerIndex++;
      return {
        id: `command-${String(nextCommandHandlerIndex)}`,
        name: `Command ${String(nextCommandHandlerIndex)}`
      };
    }

    // The library's command switches ask every handler since 13.1.0; a mocked command adds no menu item.
    public isMenuCommand(): boolean {
      return false;
    }

    public onRegistered(): Promise<void> {
      return noopAsync();
    }
  }
}));

vi.mock('./command-handlers/check-consistency-command-handler.ts', () => ({ CheckConsistencyCommandHandler: CommandHandlerMock }));

// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import { translationsMap } from './i18n/locales/translations-map.ts';
// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import { Plugin } from './plugin.ts';

const PLUGIN_ID = 'consistent-attachments-and-links';
const PLUGIN_NAME = 'Consistent Attachments and Links';

const manifest = castTo<PluginManifest>({
  author: 'test',
  description: 'test',
  id: PLUGIN_ID,
  minAppVersion: '1.0.0',
  name: PLUGIN_NAME,
  version: '1.0.0'
});

// The contract the stand-in provider publishes.
const PROVIDER_API_VERSION = '1.0.0';

let app: AppOriginal;
let providerComponent: Component;

function asPrivate(plugin: Plugin): PluginPrivate {
  return castTo<PluginPrivate>(plugin);
}

async function createLoadedPlugin(): Promise<Plugin> {
  const plugin = new Plugin(app, manifest);
  // PluginBase.onload is async, and the synchronous mock Component.load() would not await it, so the real async load path is driven directly (as the library reference test does).
  await plugin.onload();
  return plugin;
}

function hasRegisteredRenameDeleteHandler(): boolean {
  return getObsidianLibState('renameDeleteHandlersMap', new Map<string>()).value.has(PLUGIN_ID);
}

/**
 * The parameters of one of the two settings migrations, found by the plugin they are offered to.
 *
 * @param providerPluginId - The plugin that owns those settings now.
 * @returns The parameters that migration was constructed with.
 */
function migrationParams(providerPluginId = 'advanced-rename-and-delete-handler'): SettingsMigrationComponentParams {
  const call = settingsMigrationStub.mock.calls.find(([params]) => params.providerPluginId === providerPluginId);
  if (!call) {
    throw new Error('SettingsMigrationComponent was not constructed.');
  }
  return call[0];
}

/**
 * The names a reason marks as code, in order.
 *
 * @param reason - A dependency or suggestion reason.
 * @returns The text of every `code` element in it; none for a plain string.
 */
function reasonCodeNames(reason: DocumentFragment | string | undefined): string[] {
  return typeof reason === 'object' ? Array.from(reason.querySelectorAll('code'), (code) => code.textContent) : [];
}

function reasonText(reason: DocumentFragment | string | undefined): string {
  return typeof reason === 'object' ? reason.textContent : reason ?? '';
}

function seedOnRawTarget(strictProxiedObject: object, key: string, value: unknown): void {
  const proxyWithTarget = castTo<Partial<Record<symbol, object>>>(strictProxiedObject);
  const rawTarget = proxyWithTarget[STRICT_PROXY_TARGET_SYMBOL] ?? strictProxiedObject;
  castTo<Record<string, unknown>>(rawTarget)[key] = value;
}

function suggestionParams(suggestedPluginId = 'obsidian-custom-attachment-location'): PluginSuggestionComponentParams {
  const call = pluginSuggestionStub.mock.calls.find(([params]) => params.suggestedPluginId === suggestedPluginId);
  if (!call) {
    throw new Error(`PluginSuggestionComponent was not constructed for ${suggestedPluginId}.`);
  }
  return call[0];
}

/**
 * Withdraws the stand-in provider's API, as `Advanced Rename and Delete Handler` being disabled would.
 */
function unpublishProviderApi(): void {
  providerComponent.unload();
}

// The first `onload` in this file pays the cold plugin load (module graph, lazy imports, JIT): measured idle at
// 913 ms against 20-200 ms for every later load. On a machine shared by several gates it scales past vitest's
// 5 s default, which made the coverage gate fail on whichever case loads first while the file passed alone.
// The bound is for the whole suite, not one case, so reordering the cases cannot move the failure elsewhere.
const PLUGIN_SUITE_TIMEOUT_IN_MILLISECONDS = 30_000;

// --- Tests ---

describe('Plugin', { timeout: PLUGIN_SUITE_TIMEOUT_IN_MILLISECONDS }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Each test loads a fresh plugin and never unloads it, and the library's contexts initialize only once
    // per load, so they are reset here the way the plugin context's own unload would reset them.
    Library.resetToDefault();
    ObsidianLibrary.resetToDefault();
    // The settings object is shared across tests, and `editAndSave` really writes to it, so the pending value
    // has to be put back or a later test inherits an earlier one's.
    hoisted.mockSettings.proposedRenameDeleteSettings = null;
    hoisted.mockSettings.proposedCollectSettings = null;
    hoisted.mockSettings.isCustomAttachmentLocationSuggestionDeclined = false;
    hoisted.mockSettings.isVaultCaretakerSuggestionDeclined = false;
    hoisted.mockSettings.isPathIgnored.mockReturnValue(false);
    nextCommandHandlerIndex = 0;

    const appMock = App.createConfigured__();
    appMock.workspace.onLayoutReady = vi.fn((callback: () => void) => {
      callback();
    });
    app = appMock.asOriginalType__();

    // Expose the app as the global instance so obsidian-lib helpers that resolve the app without an explicit argument (debug controller, permanent notices) reach it.
    castTo<AppGlobal>(window).app = app;

    // What the dependency gate reaches when the dependency is missing: it registers a settings tab explaining
    // what to install. `obsidian-test-mocks` does not model `app.setting`.
    seedOnRawTarget(app, 'setting', {
      addSettingTab: vi.fn(),
      removeSettingTab: vi.fn()
    });

    // `Advanced Rename and Delete Handler` is a declared dependency, so everything past the base loads only once
    // its API is published. An empty API is enough: the gate checks only that one is there, at a matching
    // version. Each test gets a fresh app, and with it a fresh registry.
    providerComponent = new Component();
    providerComponent.load();
    publishPluginApi({
      api: {},
      apiVersion: PROVIDER_API_VERSION,
      component: providerComponent,
      plugin: castTo<PluginOriginal>({ manifest: { id: 'advanced-rename-and-delete-handler' } })
    });
  });

  describe('createTranslationsMap', () => {
    it('should return the translations map', () => {
      const plugin = new Plugin(app, manifest);
      expect(asPrivate(plugin).createTranslationsMap()).toBe(translationsMap);
    });
  });

  describe('onloadImpl', () => {
    it('should load the plugin without throwing', async () => {
      const plugin = await createLoadedPlugin();
      expect(plugin).toBeInstanceOf(Plugin);
    });

    it('should register all commands with the plugin', async () => {
      const plugin = await createLoadedPlugin();
      // The plugin wires the OpenBugReport and OpenDemoVault handlers plus 3 feature command handlers and the library's Undo a bulk operation... handler through the real CommandHandlerComponent, and PluginBase auto-registers UnlockActiveNoteCommandHandler, for 7 total. The four collect and move commands left for `Custom Attachment Location` in 5.0.0, and Reorganize vault was retired.
      expect(castTo<CommandsHolder>(plugin).commands__.size).toBe(7);
    });

    it('should register the open demo vault command', async () => {
      const plugin = new Plugin(app, manifest);
      const addCommandSpy = vi.spyOn(plugin, 'addCommand');
      await plugin.onload();
      expect(addCommandSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'open-demo-vault' }));
    });

    it('should register the report bug command', async () => {
      const plugin = new Plugin(app, manifest);
      const addCommandSpy = vi.spyOn(plugin, 'addCommand');
      await plugin.onload();
      expect(addCommandSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'report-bug' }));
    });

    it('should register the fix broken links command and its view', async () => {
      const plugin = new Plugin(app, manifest);
      const addCommandSpy = vi.spyOn(plugin, 'addCommand');
      const registerViewSpy = vi.spyOn(app.viewRegistry, 'registerView');
      await plugin.onload();
      expect(addCommandSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'fix-broken-links' }));
      expect(registerViewSpy).toHaveBeenCalledWith('consistent-attachments-and-links-broken-links', expect.any(Function));
      const [, viewCreator] = registerViewSpy.mock.calls[0] ?? [];
      expect(viewCreator?.(WorkspaceLeaf.create2__(castTo<App>(app)).asOriginalType3__())).toBeInstanceOf(BrokenLinksView);
      plugin.unload();
    });

    it('should add the settings tab to the plugin', async () => {
      const plugin = await createLoadedPlugin();
      expect(castTo<SettingTabsHolder>(plugin).settingTabs__).toHaveLength(1);
    });
  });

  describe('rename and delete handling', () => {
    // `Advanced Rename and Delete Handler` owns rename/delete handling since 4.0.0. Two handlers acting on one
    // rename corrupts links and moves attachments twice, so this plugin must register none — the inverse of
    // what it used to assert.
    it('should not register a rename/delete handler of its own', async () => {
      await createLoadedPlugin();
      expect(hasRegisteredRenameDeleteHandler()).toBe(false);
    });

    it('should declare Advanced Rename and Delete Handler as a dependency it cannot run without', () => {
      const plugin = new Plugin(app, manifest);

      const [dependency, ...rest] = castTo<PluginDependenciesProbe>(plugin).getPluginDependencies();

      expect(rest).toEqual([]);
      expect(dependency?.pluginId).toBe('advanced-rename-and-delete-handler');
      expect(dependency?.pluginName).toBe('Advanced Rename and Delete Handler');
      // This plugin only ever migrates, which every `1.x` contract supports.
      expect(dependency?.apiVersionRange).toBe('^1');
      // Up to 3.0.0 it publishes into the registry obsidian-lib 6 stopped reading, so 3.0.1 is the first release
      // this plugin can see at all.
      expect(dependency?.minPluginVersion).toBe('3.0.1');
      expect(reasonText(dependency?.reason)).toContain('no longer handles renames and deletions');
      expect(reasonCodeNames(dependency?.reason)).toEqual(['Consistent Attachments and Links', 'Advanced Rename and Delete Handler']);
    });

    it('should load nothing of its own while the dependency is missing', async () => {
      unpublishProviderApi();
      const plugin = new Plugin(app, manifest);
      await plugin.onload();

      expect(settingsMigrationStub).not.toHaveBeenCalled();
      expect(castTo<SettingTabsHolder>(plugin).settingTabs__).toHaveLength(0);
      plugin.unload();
    });

    // Commands registered from `onloadImpl` belong to the feature surface, which unloads whenever the
    // dependency goes away — so they leave the palette with it rather than calling into torn-down components.
    it('should withdraw its own commands once the dependency goes away', async () => {
      const plugin = await createLoadedPlugin();
      const commands = castTo<CommandsHolder>(plugin).commands__;
      expect(commands.size).toBe(7);

      unpublishProviderApi();
      await waitForAllAsyncOperations();

      // Only the base's own Unlock active note command is left, which belongs to no surface.
      expect(commands.size).toBe(1);
      plugin.unload();
    });

    it('should offer the legacy rename and delete settings to the new owner', async () => {
      await createLoadedPlugin();
      expect(migrationParams().providerPluginId).toBe('advanced-rename-and-delete-handler');
      expect(migrationParams().sourcePluginId).toBe(PLUGIN_ID);
      expect(migrationParams().apiVersionRange).toBe('^1');
    });

    it('should offer nothing while no legacy values are pending', async () => {
      await createLoadedPlugin();
      expect(migrationParams().getProposedSettings()).toBeNull();
    });

    it('should offer the pending values once the settings carry them', async () => {
      await createLoadedPlugin();
      const proposal = { shouldHandleDeletions: true, shouldHandleRenames: true };
      hoisted.mockSettings.proposedRenameDeleteSettings = proposal;

      expect(migrationParams().getProposedSettings()).toBe(proposal);
    });

    // Retiring through `editAndSave` rather than `setProperty` is what makes the retirement outlive a
    // reload; the in-memory-only variant would offer the migration again forever.
    it('should retire the pending values to disk once the migration is applied', async () => {
      await createLoadedPlugin();
      hoisted.mockSettings.proposedRenameDeleteSettings = { shouldHandleRenames: true };
      hoisted.editAndSave.mockClear();

      await migrationParams().retireProposedSettings();

      expect(hoisted.editAndSave).toHaveBeenCalledOnce();
      expect(migrationParams().getProposedSettings()).toBeNull();
    });
  });

  describe('attachment collecting', () => {
    it('should offer the legacy collect settings to Custom Attachment Location', async () => {
      await createLoadedPlugin();
      const params = migrationParams('obsidian-custom-attachment-location');
      expect(params.sourcePluginId).toBe(PLUGIN_ID);
      // `migrateSettings` arrived in that plugin's contract 1.1.0.
      expect(params.apiVersionRange).toBe('^1.1.0');
    });

    it('should offer the pending collect values once the settings carry them', async () => {
      await createLoadedPlugin();
      expect(migrationParams('obsidian-custom-attachment-location').getProposedSettings()).toBeNull();
      const proposal = { shouldCollectAttachmentsAutomatically: true };
      hoisted.mockSettings.proposedCollectSettings = proposal;

      expect(migrationParams('obsidian-custom-attachment-location').getProposedSettings()).toBe(proposal);
    });

    it('should retire the pending collect values to disk once the migration is applied', async () => {
      await createLoadedPlugin();
      hoisted.mockSettings.proposedCollectSettings = { shouldCollectAttachmentsAutomatically: true };
      hoisted.editAndSave.mockClear();

      await migrationParams('obsidian-custom-attachment-location').retireProposedSettings();

      expect(hoisted.editAndSave).toHaveBeenCalledOnce();
      expect(hoisted.mockSettings.proposedCollectSettings).toBeNull();
    });

    // A suggestion, not a dependency: every feature left here works without it.
    it('should suggest Custom Attachment Location rather than depend on it', async () => {
      const plugin = await createLoadedPlugin();
      expect(suggestionParams().suggestedPluginId).toBe('obsidian-custom-attachment-location');
      expect(suggestionParams().suggestedPluginName).toBe('Custom Attachment Location');
      expect(reasonText(suggestionParams().reason)).toContain('no longer collects attachments');
      expect(reasonCodeNames(suggestionParams().reason)).toEqual(['Consistent Attachments and Links', 'Custom Attachment Location']);
      const dependencyIds = castTo<PluginDependenciesProbe>(plugin).getPluginDependencies().map((dependency) => dependency.pluginId);
      expect(dependencyIds).not.toContain('obsidian-custom-attachment-location');
    });

    // A fresh install never collected here, so it is not asked on load.
    it('should not ask on load while no collect settings are pending', async () => {
      await createLoadedPlugin();
      expect(suggestionParams().isSuggestionDeclined()).toBe(true);
    });

    it('should ask on load while collect settings are pending and the suggestion was not declined', async () => {
      await createLoadedPlugin();
      hoisted.mockSettings.proposedCollectSettings = { collectAttachmentUsedByMultipleNotesMode: 'Copy' };
      expect(suggestionParams().isSuggestionDeclined()).toBe(false);

      hoisted.mockSettings.isCustomAttachmentLocationSuggestionDeclined = true;
      expect(suggestionParams().isSuggestionDeclined()).toBe(true);
    });

    it('should persist a decline', async () => {
      await createLoadedPlugin();
      hoisted.editAndSave.mockClear();

      await suggestionParams().setSuggestionDeclined(true);

      expect(hoisted.editAndSave).toHaveBeenCalledOnce();
      expect(hoisted.mockSettings.isCustomAttachmentLocationSuggestionDeclined).toBe(true);
    });

    // Deprecated in favour of it: every user is asked on load until they decline.
    it('should suggest Vault Caretaker as the replacement', async () => {
      await createLoadedPlugin();
      const params = suggestionParams('vault-caretaker');
      expect(params.suggestedPluginName).toBe('Vault Caretaker');
      expect(reasonText(params.reason)).toContain('is deprecated');
      expect(reasonText(params.reason)).toContain('offers to import these settings');
      expect(reasonCodeNames(params.reason)).toEqual(['Consistent Attachments and Links', 'Vault Caretaker', 'Consistent Attachments and Links']);
      expect(params.isSuggestionDeclined()).toBe(false);

      hoisted.mockSettings.isVaultCaretakerSuggestionDeclined = true;
      expect(params.isSuggestionDeclined()).toBe(true);
    });

    it('should persist a Vault Caretaker decline', async () => {
      await createLoadedPlugin();
      hoisted.editAndSave.mockClear();

      await suggestionParams('vault-caretaker').setSuggestionDeclined(true);

      expect(hoisted.editAndSave).toHaveBeenCalledOnce();
      expect(hoisted.mockSettings.isVaultCaretakerSuggestionDeclined).toBe(true);
    });
  });
});
/* eslint-enable @typescript-eslint/no-extraneous-class, @typescript-eslint/no-useless-constructor -- End of test file. */
