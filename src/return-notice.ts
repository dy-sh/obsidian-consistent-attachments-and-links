import { type App, Notice, type Plugin } from 'obsidian';

import type { Context } from './context.ts';

import { isHandledElsewhere } from './file-events.ts';
import { isFromVersions4To6, isRecord, RETURN_NOTICE_KEY } from './settings.ts';

/**
 * Tells those who come from versions 4 to 6, once per vault, that the plugin does its work again: version 6.0.0 told them
 * that it is no longer needed. `saved` is what `data.json` held when the plugin started.
 */
export async function showReturnNotice(plugin: Plugin, context: Context, saved: unknown): Promise<void> {
  if (!isFromVersions4To6(saved)) {
    return;
  }
  // Read again, because the settings may have been saved since the start. Everything else in the file stays as it is.
  const current: unknown = await plugin.loadData();
  await plugin.saveData({ ...isRecord(current) ? current : {}, [RETURN_NOTICE_KEY]: true });

  const paragraphs = [
    'The main features removed in versions 4 to 6 are back. This plugin no longer needs Advanced Rename and Delete Handler, Custom Attachment Location, Better Markdown Links or Vault Caretaker.',
    ...isHandledElsewhere(context)
      ? ['Advanced Rename and Delete Handler is enabled, so this plugin leaves moves and deletions to it. Check that they are turned on there, or disable it if no other plugin needs it.']
      : [],
    'Please check the settings before you move or delete notes.'
  ];
  const content = createFragment((fragment) => {
    const box = fragment.createDiv({ cls: 'consistent-attachments-notice' });
    box.createEl('strong', { text: 'Consistent Attachments and Links works on its own again' });
    for (const text of paragraphs) {
      box.createEl('p', { text });
    }
    box.createEl('button', { text: 'Open settings' }).addEventListener('click', () => {
      openSettings(context.app, plugin.manifest.id);
    });
  });
  // Stays until it is clicked.
  new Notice(content, 0);
}

function openSettings(app: App, tabId: string): void {
  app.setting.open();
  app.setting.openTabById(tabId);
}
