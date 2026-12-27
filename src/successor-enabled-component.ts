import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { App } from 'obsidian';

import { ComponentEx } from '@mnaoumov/obsidian-lib/components/component-ex';
import { CallbackLayoutReadyComponent } from '@mnaoumov/obsidian-lib/components/layout-ready-component';
import { appendCodeBlock } from '@mnaoumov/obsidian-lib/html-element';
import {
  getInstalledPluginState,
  InstalledPluginState
} from '@mnaoumov/obsidian-lib/plugin/plugin-install-state';
import { convertAsyncToSync } from '@mnaoumov/typescript-lib/async';
import { ButtonComponent } from 'obsidian';

/**
 * Only Uninstall: the successor has already taken over everything, so keeping this plugin installed but disabled
 * keeps nothing the user needs. The label is the bare verb, because the message right above names the plugin.
 */
const UNINSTALL_BUTTON_TEXT = 'Uninstall';

interface SuccessorEnabledComponentConstructorParams {
  readonly app: App;
  readonly pluginId: string;
  readonly pluginName: string;
  readonly pluginNoticeComponent: PluginNoticeComponent;
  readonly successorPluginId: string;
  readonly successorPluginName: string;
}

/**
 * Once the successor is enabled, this plugin has nothing left to offer, so it asks to be removed: a notice on
 * load and a settings-tab banner, each with exactly one button, uninstall. There is deliberately no
 * decline, because staying installed beside the successor does nothing for the user.
 *
 * This is the counterpart of the successor suggestion, which covers the case where the successor is NOT enabled.
 */
export class SuccessorEnabledComponent extends ComponentEx {
  private readonly app: App;
  private readonly pluginId: string;
  private readonly pluginName: string;
  private readonly pluginNoticeComponent: PluginNoticeComponent;
  private readonly successorPluginId: string;
  private readonly successorPluginName: string;

  public constructor(params: SuccessorEnabledComponentConstructorParams) {
    super();
    this.app = params.app;
    this.pluginId = params.pluginId;
    this.pluginName = params.pluginName;
    this.pluginNoticeComponent = params.pluginNoticeComponent;
    this.successorPluginId = params.successorPluginId;
    this.successorPluginName = params.successorPluginName;
  }

  public isSuccessorEnabled(): boolean {
    return getInstalledPluginState({
      app: this.app,
      pluginId: this.successorPluginId
    }) === InstalledPluginState.Enabled;
  }

  // Layout-ready, because plugins load in an unspecified order, so the successor may be enabled a moment after
  // this plugin.
  public override onload(): void {
    this.addChild(
      new CallbackLayoutReadyComponent(this.app, () => {
        if (!this.isSuccessorEnabled()) {
          return;
        }

        // It stays until the user clicks Uninstall: no timeout, no hiding on a stray click and no close button,
        // because there is deliberately no decline. Uninstalling unloads this plugin, which hides it.
        this.pluginNoticeComponent.showNotice(
          createFragment((fragmentEl) => {
            this.renderMessage(fragmentEl);
          }),
          {
            buttons: [{
              isCta: true,
              onClick: (): Promise<void> => this.uninstall(),
              // A failed uninstall leaves the question open.
              shouldHideNotice: false,
              text: UNINSTALL_BUTTON_TEXT
            }],
            shouldHideOnClick: false,
            shouldShowCloseButton: false
          }
        );
      })
    );
  }

  public renderBanner(containerEl: HTMLElement): void {
    const bannerEl = containerEl.createDiv();
    this.renderMessage(bannerEl);
    const buttonsEl = bannerEl.createDiv({ cls: 'consistent-attachments-and-links-successor-enabled-buttons' });
    new ButtonComponent(buttonsEl)
      .setButtonText(UNINSTALL_BUTTON_TEXT)
      .setCta()
      .onClick(convertAsyncToSync(() => this.uninstall()));
  }

  private renderMessage(containerEl: DocumentFragment | HTMLElement): void {
    const messageEl = containerEl.createDiv();
    // `appendCodeBlock`, not a bare `<code>`: inside a notice a bare one only changes the font, so the names do not
    // read as code.
    appendCodeBlock(messageEl, this.successorPluginName);
    messageEl.appendText(' is enabled and replaces ');
    appendCodeBlock(messageEl, this.pluginName);
    messageEl.appendText(', which no longer does anything. Uninstall it.');
  }

  private async uninstall(): Promise<void> {
    await this.app.plugins.uninstallPlugin(this.pluginId);
  }
}
