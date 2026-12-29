import { type App, Notice, type Plugin, PluginSettingTab, Setting, type SettingDefinitionItem } from 'obsidian';

import type { Context } from './context.ts';
import type { SettingsData } from './settings.ts';

import { isHandledElsewhere } from './file-events.ts';
import { showWarning } from './modals.ts';
import { getPathListError } from './paths.ts';

interface Row {
  readonly desc: string;
  readonly name: string;
  readonly render: (setting: Setting) => void;
}

interface Group {
  readonly heading: string;
  readonly items: Row[];
}

type KeysOf<T> = { [Key in keyof SettingsData]: SettingsData[Key] extends T ? Key : never }[keyof SettingsData];

const HANDLED_ELSEWHERE = {
  desc: 'Advanced Rename and Delete Handler is enabled, so this plugin does not act when a note is moved, renamed or deleted. Check that the other plugin is set up to handle that, or disable that plugin to let this one do it.',
  name: 'Another plugin handles moves and deletions'
};
const PATHS_HELP = 'One entry per line: a path from the vault root, a glob such as *.pdf, or a /regular expression/.';

export class SettingsTab extends PluginSettingTab {
  private readonly context: Context;
  private readonly save: () => Promise<void>;

  public constructor(app: App, plugin: Plugin, context: Context, save: () => Promise<void>) {
    super(app, plugin);
    this.context = context;
    this.save = save;
  }

  /** Obsidian 1.13 and later draws the tab from this, and finds the settings in its search. */
  public override getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      { ...HANDLED_ELSEWHERE, visible: () => isHandledElsewhere(this.context) },
      ...this.getGroups().map((group) => ({ ...group, type: 'group' as const }))
    ];
  }

  /** Draws the same settings in earlier versions, which do not know `getSettingDefinitions`. */
  public override display(): void {
    this.containerEl.empty();
    if (isHandledElsewhere(this.context)) {
      new Setting(this.containerEl).setName(HANDLED_ELSEWHERE.name).setDesc(HANDLED_ELSEWHERE.desc);
    }
    for (const { heading, items } of this.getGroups()) {
      new Setting(this.containerEl).setName(heading).setHeading();
      for (const { desc, name, render } of items) {
        render(new Setting(this.containerEl).setName(name).setDesc(desc));
      }
    }
  }

  private getGroups(): Group[] {
    return [
      {
        heading: 'Moving and renaming',
        items: [
          this.getToggle('shouldMoveAttachmentsWithNote', 'Move attachments with note', 'When a note is moved, move the attachments that only this note uses and that are in its folder or in its attachment folder.', true),
          this.getToggle('shouldUpdateLinks', 'Update links', 'Update links without asking when notes or attachments are moved or renamed, and keep relative paths exact.'),
          this.getToggle('shouldChangeNoteBacklinksDisplayText', 'Update link text on rename', 'When a note is renamed, also change the text of links that repeat its old name.'),
          this.getToggle('shouldDeleteExistingFilesWhenMovingNote', 'Delete duplicate attachments on move', 'When the destination already has an identical file with the same name, use that file and delete the duplicate. A file with other content is never replaced: the moved one gets a new name.', true)
        ]
      },
      {
        heading: 'Deleting',
        items: [
          this.getToggle('shouldDeleteAttachmentsWithNote', 'Delete unused attachments with note', 'When a note is deleted, delete its attachments that nothing else links to.', true),
          this.getToggle('shouldAskBeforeDeletingAttachments', 'Ask before deleting attachments', 'Show the list of the unused attachments first. Several notes deleted at once make one list.'),
          this.getDropdown('emptyFolderBehavior', 'Empty folder behavior', 'What to do with a folder that becomes empty when attachments leave it or a note in it is deleted.', {
            Delete: 'Delete',
            DeleteWithEmptyParents: 'Delete with empty parents',
            Keep: 'Keep'
          })
        ]
      },
      {
        heading: 'Collecting attachments',
        items: [
          this.getToggle('shouldCollectAttachmentsAutomatically', 'Collect attachments automatically', 'Move the attachments of a note to their folder each time the note is edited.', true),
          this.getDropdown('collectAttachmentUsedByMultipleNotesMode', 'Attachment used by several notes: collecting', 'What the "Collect attachments" commands do with it.', {
            Cancel: 'Stop collecting',
            Copy: 'Copy',
            Move: 'Move',
            Prompt: 'Ask',
            Skip: 'Skip'
          }),
          this.getDropdown('moveAttachmentToProperFolderUsedByMultipleNotesMode', 'Attachment used by several notes: moving', 'What "Move attachment to proper folder" does when the notes have different attachment folders.', {
            Cancel: 'Stop',
            CopyAll: 'Copy for each note',
            Prompt: 'Ask',
            Skip: 'Skip'
          }),
          this.getList('excludePathsFromAttachmentCollecting', 'Attachments that are never collected', PATHS_HELP),
          this.getList('sharedAttachmentPaths', 'Shared attachment folders', `Attachments here belong to all notes, such as logos and templates. They are never collected, moved or deleted with a note, and the report does not call them misplaced. ${PATHS_HELP}`),
          this.getList('attachmentUnitFolderPaths', 'Folders that count as one attachment', `When an attachment inside such a folder is collected, the whole folder moves. Useful for a saved web page with its files. ${PATHS_HELP}`),
          this.getToggle('shouldAddCommandsToFileMenu', 'Add commands to file menu', 'Show the commands for attachments in the context menu of files and folders.')
        ]
      },
      {
        heading: 'Scope',
        items: [
          this.getList('includePaths', 'Include paths', `Work only with these files. Empty means the whole vault. ${PATHS_HELP}`),
          this.getList('excludePaths', 'Exclude paths', `Never touch these files. ${PATHS_HELP}`),
          this.getList('treatAsAttachmentExtensions', 'Notes that are attachments', 'Files with these extensions move like attachments, and their links are not converted. One extension per line, for example .excalidraw.md.', false),
          {
            desc: 'The note that "Check vault consistency" writes.',
            name: 'Consistency report',
            render: (setting) => {
              setting.addText((text) => text.setValue(this.context.settings.data.consistencyReportFile).onChange((value) => {
                this.change('consistencyReportFile', value);
              }));
            }
          }
        ]
      }
    ];
  }

  private getDropdown<Key extends 'collectAttachmentUsedByMultipleNotesMode' | 'emptyFolderBehavior' | 'moveAttachmentToProperFolderUsedByMultipleNotesMode'>(
    key: Key,
    name: string,
    desc: string,
    options: Record<SettingsData[Key], string>
  ): Row {
    const render = (setting: Setting): void => {
      setting.addDropdown((dropdown) => dropdown.addOptions(options).setValue(this.context.settings.data[key]).onChange((value) => {
        this.change(key, value as SettingsData[Key]);
      }));
    };
    return { desc, name, render };
  }

  private getList(key: KeysOf<string[]>, name: string, desc: string, isPathList = true): Row {
    const render = (setting: Setting): void => {
      setting.addTextArea((area) => {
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
    };
    return { desc, name, render };
  }

  private getToggle(key: KeysOf<boolean>, name: string, desc: string, isDangerous = false): Row {
    const render = (setting: Setting): void => {
      setting.addToggle((toggle) => toggle.setValue(this.context.settings.data[key]).onChange((value) => {
        this.change(key, value);
        if (value && isDangerous) {
          void showWarning(this.app, {
            paragraphs: [`"${name}" changes files in your vault by itself.`, 'Back up your vault first, and try the setting on a few notes.'],
            title: 'Back up your vault'
          });
        }
      }));
    };
    return { desc, name, render };
  }

  private change<Key extends keyof SettingsData>(key: Key, value: SettingsData[Key]): void {
    this.context.settings.data[key] = value;
    this.context.settings.refresh();
    void this.save();
  }
}
