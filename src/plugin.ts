import { PluginSettingsTabComponent } from '@mnaoumov/obsidian-lib/components/plugin-settings-tab-component';
import { PluginSuggestionComponent } from '@mnaoumov/obsidian-lib/components/plugin-suggestion-component';
import { PluginDataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import { appendCodeBlock } from '@mnaoumov/obsidian-lib/html-element';
import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';
import { PluginEventSourceImpl } from '@mnaoumov/obsidian-lib/plugin/plugin-event-source';

import { PluginSettingsComponent } from './plugin-settings-component.ts';
import { PluginSettingsTab } from './plugin-settings-tab.ts';
import { SettingsKeepingDataHandler } from './settings-keeping-data-handler.ts';
import { SuccessorEnabledComponent } from './successor-enabled-component.ts';
import {
  VAULT_CARETAKER_PLUGIN_ID,
  VAULT_CARETAKER_PLUGIN_NAME
} from './vault-caretaker.ts';

// The plugin's one job is to point to its successor. It used to report and repair inconsistent links and attachments, and every part of
// that is gone: `Vault Caretaker` carries it now, and offers to import this plugin's settings when it first starts.
export class Plugin extends PluginBase {
  protected override onloadImpl(): void {
    const pluginSettingsComponent = this.addChild(
      new PluginSettingsComponent({
        // Keeps the earlier versions' settings in `data.json`, which `Vault Caretaker` offers to import when it first starts.
        dataHandler: new SettingsKeepingDataHandler(new PluginDataHandler(this)),
        pluginEventSource: new PluginEventSourceImpl(this)
      })
    );
    this.pluginSettingsComponent = pluginSettingsComponent;

    // Shown while the successor is not enabled: installed but disabled, or not installed at all.
    const pluginSuggestionComponent = this.addChild(
      new PluginSuggestionComponent({
        app: this.app,
        isSuggestionDeclined: (): boolean => pluginSettingsComponent.settings.isVaultCaretakerSuggestionDeclined,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginSettingsComponent,
        reason: createSuggestionReason(this.manifest.name),
        // `editAndSave`, not `setProperty`: a decline has to outlive a reload, and `setProperty` only edits
        // the in-memory state.
        setSuggestionDeclined: async (isDeclined): Promise<void> => {
          await pluginSettingsComponent.editAndSave((settings) => {
            settings.isVaultCaretakerSuggestionDeclined = isDeclined;
          });
        },
        suggestedPluginId: VAULT_CARETAKER_PLUGIN_ID,
        suggestedPluginName: VAULT_CARETAKER_PLUGIN_NAME
      })
    );

    // Shown once the successor is enabled.
    const successorEnabledComponent = this.addChild(
      new SuccessorEnabledComponent({
        app: this.app,
        pluginId: this.manifest.id,
        pluginName: this.manifest.name,
        pluginNoticeComponent: this.pluginNoticeComponent,
        successorPluginId: VAULT_CARETAKER_PLUGIN_ID,
        successorPluginName: VAULT_CARETAKER_PLUGIN_NAME
      })
    );

    const pluginSettingsTab = new PluginSettingsTab({
      plugin: this,
      pluginSettingsComponent,
      pluginSuggestionComponent,
      successorEnabledComponent
    });
    this.addChild(
      new PluginSettingsTabComponent({
        plugin: this,
        pluginSettingsTab
      })
    );
  }
}

function createSuggestionReason(pluginName: string): DocumentFragment {
  return createFragment((fragment) => {
    appendCodeBlock(fragment, pluginName);
    fragment.appendText(' no longer does anything: ');
    appendCodeBlock(fragment, VAULT_CARETAKER_PLUGIN_NAME);
    fragment.appendText(' replaced it and offers to import its settings when it first starts. Install it, import them, then uninstall ');
    appendCodeBlock(fragment, pluginName);
    fragment.appendText('.');
  });
}
