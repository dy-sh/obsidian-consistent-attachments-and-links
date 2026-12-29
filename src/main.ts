import { type Menu, Plugin, type TAbstractFile, TFile, TFolder } from 'obsidian';

import type { Conversion } from './convert.ts';

import { fixBrokenLinks } from './broken-links.ts';
import { collectAttachments, moveToProperFolder } from './collect.ts';
import { Context } from './context.ts';
import { convertLinks } from './convert.ts';
import { handleDeletion, watchRenames } from './file-events.ts';
import { deleteEmptyFolders } from './folders.ts';
import { askConfirmation, showWarning } from './modals.ts';
import { fixIncompatibleNames } from './names.ts';
import { isInFolder } from './paths.ts';
import { checkConsistency } from './report.ts';
import { showReturnNotice } from './return-notice.ts';
import { SettingsTab } from './settings-tab.ts';
import { Settings } from './settings.ts';

const AUTOMATIC_COLLECT_DELAY = 1000;

const CONVERSIONS: readonly { conversion: Conversion; id: string; name: string }[] = [
  { conversion: { isEmbed: false, kind: 'to-markdown' }, id: 'replace-all-wikilinks-with-markdown-links', name: 'Replace all wikilinks with Markdown links' },
  { conversion: { isEmbed: true, kind: 'to-markdown' }, id: 'replace-all-wiki-embeds-with-markdown-embeds', name: 'Replace all wiki embeds with Markdown embeds' },
  { conversion: { isEmbed: true, kind: 'to-relative' }, id: 'convert-all-embed-paths-to-relative', name: 'Convert all embed paths to relative' },
  { conversion: { isEmbed: false, kind: 'to-relative' }, id: 'convert-all-link-paths-to-relative', name: 'Convert all link paths to relative' }
];

export default class ConsistentAttachmentsAndLinksPlugin extends Plugin {
  private readonly collectTimers = new Map<string, number>();
  private context!: Context;

  public override async onload(): Promise<void> {
    const saved: unknown = await this.loadData();
    this.context = new Context(this.app, new Settings(saved));
    this.addSettingTab(new SettingsTab(this.app, this, this.context, () => this.saveSettings()));
    this.addCommands();
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      this.addMenuItems(menu, [file]);
    }));
    this.registerEvent(this.app.workspace.on('files-menu', (menu, files) => {
      this.addMenuItems(menu, files);
    }));
    this.register(watchRenames(this.context));
    this.register(() => {
      this.context.isUnloaded = true;
      for (const timer of this.collectTimers.values()) {
        window.clearTimeout(timer);
      }
    });

    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(this.app.metadataCache.on('deleted', (file, cache) => {
        handleDeletion(this.context, file, cache).catch((error: unknown) => {
          console.error('Consistent Attachments and Links:', error);
        });
      }));
      this.registerEvent(this.app.metadataCache.on('changed', (file) => {
        this.collectLater(file);
      }));
      void this.showBackupWarning().then(() => showReturnNotice(this, this.context, saved));
    });
  }

  public override async onExternalSettingsChange(): Promise<void> {
    this.context.settings = new Settings(await this.loadData());
  }

  private addCommands(): void {
    const { context } = this;
    this.addVaultCommand('check-consistency', 'Check vault consistency', () => checkConsistency(context));
    this.addVaultCommand('fix-broken-links', 'Fix broken links', () => fixBrokenLinks(context));
    this.addVaultCommand('fix-incompatible-paths', 'Fix incompatible names', () => fixIncompatibleNames(context));
    this.addVaultCommand('delete-empty-folders', 'Delete empty folders', async () => {
      await deleteEmptyFolders(context);
    });
    this.addVaultCommand('reorganize-vault', 'Reorganize vault', () => this.reorganizeVault());
    this.addVaultCommand('collect-attachments-entire-vault', 'Collect attachments in entire vault', async () => {
      if (await this.confirmCollecting('the whole vault')) {
        await collectAttachments(context, this.getNotes(''));
      }
    });
    this.addNoteCommand('collect-attachments-in-file', 'Collect attachments in current note', (note) => collectAttachments(context, [note]));
    this.addNoteCommand('collect-attachments-in-current-folder', 'Collect attachments in current folder', async (note) => {
      const folder = note.parent?.isRoot() === false ? note.parent.path : '';
      if (await this.confirmCollecting(folder === '' ? 'the whole vault' : folder)) {
        await collectAttachments(context, this.getNotes(folder));
      }
    });
    this.addCommand({
      checkCallback: (isChecking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || context.settings.isNote(file.path)) {
          return false;
        }
        if (!isChecking) {
          context.runCommand(() => moveToProperFolder(context, [file]));
        }
        return true;
      },
      id: 'move-attachment-to-proper-folder',
      name: 'Move attachment to proper folder'
    });
    for (const { conversion, id, name } of CONVERSIONS) {
      this.addVaultCommand(id, name, () => convertLinks(context, this.app.vault.getMarkdownFiles(), conversion));
      this.addNoteCommand(`${id}-current-note`, `${name} in current note`, (note) => convertLinks(context, [note], conversion));
    }
  }

  private addMenuItems(menu: Menu, selected: readonly TAbstractFile[]): void {
    const { context } = this;
    if (!context.settings.data.shouldAddCommandsToFileMenu) {
      return;
    }
    const files = this.app.vault.getFiles().filter((file) => selected.some((item) => item === file || (item instanceof TFolder && (item.isRoot() || isInFolder(file.path, item.path)))));
    const notes = files.filter((file) => context.settings.isNote(file.path));
    const hasFolder = selected.some((item) => item instanceof TFolder);
    if (notes.length > 0) {
      menu.addItem((item) => item.setTitle('Collect attachments').setIcon('download').onClick(() => {
        context.runCommand(async () => {
          if (!hasFolder || await this.confirmCollecting(selected.map((entry) => entry.path).join(', '))) {
            await collectAttachments(context, notes);
          }
        });
      }));
    }
    const attachments = selected.filter((item): item is TFile => item instanceof TFile && !context.settings.isNote(item.path));
    if (attachments.length > 0) {
      menu.addItem((item) => item.setTitle('Move attachment to proper folder').setIcon('folder-input').onClick(() => {
        context.runCommand(() => moveToProperFolder(context, attachments));
      }));
    }
  }

  private addNoteCommand(id: string, name: string, run: (note: TFile) => Promise<void>): void {
    this.addCommand({
      checkCallback: (isChecking) => {
        const note = this.app.workspace.getActiveFile();
        if (!note || !this.context.settings.isNote(note.path)) {
          return false;
        }
        if (!isChecking) {
          this.context.runCommand(() => run(note));
        }
        return true;
      },
      id,
      name
    });
  }

  private addVaultCommand(id: string, name: string, run: () => Promise<void>): void {
    this.addCommand({
      callback: () => {
        this.context.runCommand(run);
      },
      id,
      name
    });
  }

  private collectLater(note: TFile): void {
    const { context } = this;
    if (!context.settings.data.shouldCollectAttachmentsAutomatically || context.settings.isIgnored(note.path) || !context.settings.isNote(note.path)) {
      return;
    }
    window.clearTimeout(this.collectTimers.get(note.path));
    this.collectTimers.set(note.path, window.setTimeout(() => {
      this.collectTimers.delete(note.path);
      // A link is still being typed while the suggestions are open.
      if (activeDocument.querySelector('.suggestion-container')) {
        this.collectLater(note);
        return;
      }
      context.enqueue(async () => {
        if (this.app.vault.getFileByPath(note.path) === note) {
          await collectAttachments(context, [note], true);
        }
      }).catch(() => {
        // The queue has logged the error.
      });
    }, AUTOMATIC_COLLECT_DELAY));
  }

  private confirmCollecting(where: string): Promise<boolean> {
    return askConfirmation(this.app, {
      button: 'Collect',
      message: `Attachments of every note in ${where} will be moved to their folders. This cannot be undone, so back up your vault first.`,
      title: 'Collect attachments'
    });
  }

  private getNotes(folder: string): TFile[] {
    return this.app.vault.getFiles().filter((file) => isInFolder(file.path, folder) && this.context.settings.isNote(file.path));
  }

  private async reorganizeVault(): Promise<void> {
    const isConfirmed = await askConfirmation(this.app, {
      button: 'Reorganize',
      message: 'Wikilinks will become Markdown links, paths will become relative, attachments will be moved to their folders, and empty folders will be deleted. This cannot be undone, so back up your vault first.',
      title: 'Reorganize vault'
    });
    if (!isConfirmed) {
      return;
    }
    for (const { conversion } of CONVERSIONS) {
      await convertLinks(this.context, this.app.vault.getMarkdownFiles(), conversion);
    }
    await collectAttachments(this.context, this.getNotes(''));
    await deleteEmptyFolders(this.context);
  }

  private async saveSettings(): Promise<void> {
    await this.saveData(this.context.settings.data);
  }

  /** On the first start, settings that move or delete files by themselves are off until the user turns them on. */
  private async showBackupWarning(): Promise<void> {
    const { settings } = this.context;
    if (!settings.data.shouldShowBackupWarning) {
      return;
    }
    Object.assign(settings.data, {
      shouldCollectAttachmentsAutomatically: false,
      shouldDeleteAttachmentsWithNote: false,
      shouldDeleteExistingFilesWhenMovingNote: false,
      shouldMoveAttachmentsWithNote: false,
      shouldShowBackupWarning: false
    });
    await this.saveSettings();
    await showWarning(this.app, {
      paragraphs: [
        'Consistent Attachments and Links can move, rename and delete files in your vault.',
        'Back up your vault before you use it. The settings that change files by themselves are off until you turn them on.'
      ],
      title: 'Back up your vault'
    });
  }
}
