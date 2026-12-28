import { type App, Notice, type Plugin, PluginSettingTab, Setting } from 'obsidian';

import type { Context } from './context.ts';
import type { SettingsData } from './settings.ts';

import { isHandledElsewhere } from './file-events.ts';
import { showWarning } from './modals.ts';
import { getPathListError } from './paths.ts';

type KeysOf<T> = { [Key in keyof SettingsData]: SettingsData[Key] extends T ? Key : never }[keyof SettingsData];

const PATHS_HELP = 'One entry per line: a path from the vault root, a glob such as *.pdf, or a /regular expression/.';

export class SettingsTab extends PluginSettingTab {
  private readonly context: Context;
  private readonly save: () => Promise<void>;

  public constructor(app: App, plugin: Plugin, context: Context, save: () => Promise<void>) {
    super(app, plugin);
    this.context = context;
    this.save = save;
  }

  public override display(): void {
    this.containerEl.empty();
    if (isHandledElsewhere(this.context)) {
      new Setting(this.containerEl).setName('Another plugin handles moves and deletions').setDesc(
        'Advanced Rename and Delete Handler is enabled, so this plugin does not act when a note is moved, renamed or deleted. Disable that plugin to let this one do it.'
      );
    }

    this.addHeading('Moving and renaming');
    this.addToggle('shouldMoveAttachmentsWithNote', 'Move attachments with note', 'When a note is moved, move the attachments that only this note uses and that are in its folder or in its attachment folder.', true);
    this.addToggle('shouldUpdateLinks', 'Update links', 'Update links without asking when notes or attachments are moved or renamed, and keep relative paths exact.');
    this.addToggle('shouldChangeNoteBacklinksDisplayText', 'Update link text on rename', 'When a note is renamed, also change the text of links that repeat its old name.');
    this.addToggle('shouldDeleteExistingFilesWhenMovingNote', 'Delete duplicate attachments on move', 'When the destination already has an identical file with the same name, use that file and delete the duplicate. A file with other content is never replaced: the moved one gets a new name.', true);

    this.addHeading('Deleting');
    this.addToggle('shouldDeleteAttachmentsWithNote', 'Delete unused attachments with note', 'When a note is deleted, delete its attachments that nothing else links to.', true);
    this.addDropdown('emptyFolderBehavior', 'Empty folder behavior', 'What to do with a folder that becomes empty when attachments leave it or a note in it is deleted.', {
      Delete: 'Delete',
      DeleteWithEmptyParents: 'Delete with empty parents',
      Keep: 'Keep'
    });

    this.addHeading('Collecting attachments');
    this.addToggle('shouldCollectAttachmentsAutomatically', 'Collect attachments automatically', 'Move the attachments of a note to their folder each time the note is edited.', true);
    this.addDropdown('collectAttachmentUsedByMultipleNotesMode', 'Attachment used by several notes: collecting', 'What the "Collect attachments" commands do with it.', {
      Cancel: 'Stop collecting',
      Copy: 'Copy',
      Move: 'Move',
      Prompt: 'Ask',
      Skip: 'Skip'
    });
    this.addDropdown('moveAttachmentToProperFolderUsedByMultipleNotesMode', 'Attachment used by several notes: moving', 'What "Move attachment to proper folder" does when the notes have different attachment folders.', {
      Cancel: 'Stop',
      CopyAll: 'Copy for each note',
      Prompt: 'Ask',
      Skip: 'Skip'
    });
    this.addList('excludePathsFromAttachmentCollecting', 'Attachments that are never collected', PATHS_HELP);
    this.addList('sharedAttachmentPaths', 'Shared attachment folders', `Attachments here belong to all notes, such as logos and templates. They are never collected, moved or deleted with a note, and the report does not call them misplaced. ${PATHS_HELP}`);
    this.addList('attachmentUnitFolderPaths', 'Folders that count as one attachment', `When an attachment inside such a folder is collected, the whole folder moves. Useful for a saved web page with its files. ${PATHS_HELP}`);
    this.addToggle('shouldAddCommandsToFileMenu', 'Add commands to file menu', 'Show the commands for attachments in the context menu of files and folders.');

    this.addHeading('Scope');
    this.addList('includePaths', 'Include paths', `Work only with these files. Empty means the whole vault. ${PATHS_HELP}`);
    this.addList('excludePaths', 'Exclude paths', `Never touch these files. ${PATHS_HELP}`);
    this.addList('treatAsAttachmentExtensions', 'Notes that are attachments', 'Files with these extensions move like attachments, and their links are not converted. One extension per line, for example .excalidraw.md.', false);
    new Setting(this.containerEl).setName('Consistency report').setDesc('The note that "Check vault consistency" writes.').addText((text) =>
      text.setValue(this.context.settings.data.consistencyReportFile).onChange((value) => {
        this.change('consistencyReportFile', value);
      })
    );
  }

  private addDropdown<Key extends 'collectAttachmentUsedByMultipleNotesMode' | 'emptyFolderBehavior' | 'moveAttachmentToProperFolderUsedByMultipleNotesMode'>(
    key: Key,
    name: string,
    description: string,
    options: Record<SettingsData[Key], string>
  ): void {
    new Setting(this.containerEl).setName(name).setDesc(description).addDropdown((dropdown) =>
      dropdown.addOptions(options).setValue(this.context.settings.data[key]).onChange((value) => {
        this.change(key, value as SettingsData[Key]);
      })
    );
  }

  private addHeading(name: string): void {
    new Setting(this.containerEl).setName(name).setHeading();
  }

  private addList(key: KeysOf<string[]>, name: string, description: string, isPathList = true): void {
    new Setting(this.containerEl).setName(name).setDesc(description).addTextArea((area) => {
      area.setValue(this.context.settings.data[key].join('\n'));
      area.inputEl.rows = 4;
      // Saved when the field loses focus, so a half-typed path is never applied.
      area.inputEl.addEventListener('change', () => {
        const entries = area.getValue().split('\n').map((entry) => entry.trim()).filter(Boolean);
        const error = isPathList ? getPathListError(entries) : null;
        area.inputEl.toggleClass('consistent-attachments-invalid', error !== null);
        if (error === null) {
          this.change(key, entries);
        } else {
          new Notice(error);
        }
      });
    });
  }

  private addToggle(key: KeysOf<boolean>, name: string, description: string, isDangerous = false): void {
    new Setting(this.containerEl).setName(name).setDesc(description).addToggle((toggle) =>
      toggle.setValue(this.context.settings.data[key]).onChange((value) => {
        this.change(key, value);
        if (value && isDangerous) {
          void showWarning(this.app, {
            paragraphs: [`"${name}" changes files in your vault by itself.`, 'Back up your vault first, and try the setting on a few notes.'],
            title: 'Back up your vault'
          });
        }
      })
    );
  }

  private change<Key extends keyof SettingsData>(key: Key, value: SettingsData[Key]): void {
    this.context.settings.data[key] = value;
    this.context.settings.refresh();
    void this.save();
  }
}
