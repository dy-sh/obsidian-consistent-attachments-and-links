import { type App, Modal, Setting, type TFile } from 'obsidian';

import type { BrokenLink } from './broken-links.ts';

const MAX_ROWS = 300;

const ACTION_NAMES = { Cancel: 'Cancel', Copy: 'Copy', CopyAll: 'Copy for each note', Move: 'Move', Skip: 'Skip' } as const;

interface ChooseItemsOptions<T> {
  readonly button: string;
  readonly description: string;
  /** Nothing is selected at first, and what does not fit in the window is left out. */
  readonly isEmptyAtFirst?: boolean;
  readonly items: readonly { readonly detail: string; readonly title: string; readonly value: T }[];
  readonly title: string;
}

type SharedAction = keyof typeof ACTION_NAMES;

/** Resolves once, with the fallback when the user closes the window without an answer. */
function ask<T>(app: App, fallback: T, build: (modal: Modal, answer: (value: T) => void) => void): Promise<T> {
  return new Promise((resolve) => {
    const modal = new Modal(app);
    build(modal, (value) => {
      resolve(value);
      modal.close();
    });
    modal.onClose = (): void => {
      resolve(fallback);
    };
    modal.open();
  });
}

export function askConfirmation(app: App, params: { button: string; message: string; title: string }): Promise<boolean> {
  return ask(app, false, (modal, answer) => {
    modal.setTitle(params.title);
    modal.contentEl.createEl('p', { text: params.message });
    new Setting(modal.contentEl)
      .addButton((button) => button.setButtonText(params.button).setCta().onClick(() => {
        answer(true);
      }))
      .addButton((button) => button.setButtonText('Cancel').onClick(() => {
        answer(false);
      }));
  });
}

export function askSharedAttachment<T extends SharedAction>(
  app: App,
  params: { actions: readonly T[]; attachmentPath: string; notePaths: readonly string[] }
): Promise<{ action: 'Cancel' | T; isForAll: boolean }> {
  return ask<{ action: 'Cancel' | T; isForAll: boolean }>(app, { action: 'Cancel', isForAll: false }, (modal, answer) => {
    let isForAll = false;
    modal.setTitle('Attachment used by several notes');
    modal.contentEl.createEl('p', { text: params.attachmentPath });
    const list = modal.contentEl.createEl('ul');
    for (const path of params.notePaths) {
      list.createEl('li', { text: path });
    }
    new Setting(modal.contentEl).setName('Do the same for the other shared attachments').addToggle((toggle) => toggle.onChange((value) => {
      isForAll = value;
    }));
    const buttons = new Setting(modal.contentEl);
    for (const action of params.actions) {
      buttons.addButton((button) => button.setButtonText(ACTION_NAMES[action]).onClick(() => {
        answer({ action, isForAll });
      }));
    }
  });
}

/** Shows a list, and returns what the user left selected. Closing the window selects nothing. */
export function chooseItems<T>(app: App, options: ChooseItemsOptions<T>): Promise<T[]> {
  return ask<T[]>(app, [], (modal, answer) => {
    const isSelected = options.isEmptyAtFirst !== true;
    const chosen = new Set(isSelected ? options.items : []);
    modal.setTitle(options.title);
    modal.contentEl.createEl('p', { text: options.description });
    for (const item of options.items.slice(0, MAX_ROWS)) {
      new Setting(modal.contentEl).setName(item.title).setDesc(item.detail).addToggle((toggle) => toggle.setValue(isSelected).onChange((value) => {
        if (value) {
          chosen.add(item);
        } else {
          chosen.delete(item);
        }
      }));
    }
    if (options.items.length > MAX_ROWS) {
      modal.contentEl.createEl('p', { text: isSelected
        ? `…and ${String(options.items.length - MAX_ROWS)} more, which are included too.`
        : `Showing the first ${String(MAX_ROWS)} of ${String(options.items.length)}. Run the command again for the rest.` });
    }
    addAnswerButtons(modal, options.button, () => {
      answer(options.items.filter((item) => chosen.has(item)).map((item) => item.value));
    });
  });
}

/** Lets the user pick the file each broken link meant. A link with one candidate has it picked already. */
export function chooseTargets(app: App, links: readonly BrokenLink[]): Promise<Map<BrokenLink, TFile>> {
  return ask(app, new Map<BrokenLink, TFile>(), (modal, answer) => {
    const targets = new Map<BrokenLink, TFile>();
    const fixable = links.filter((link) => link.candidates.length > 0);
    modal.setTitle('Fix broken links');
    modal.contentEl.createEl('p', {
      text: `Broken links: ${String(links.length)}. For ${String(fixable.length)} of them the vault has a file with a similar name, alias or title. Nothing changes until you press the button below.`
    });
    for (const link of [...fixable, ...links.filter((other) => other.candidates.length === 0)].slice(0, MAX_ROWS)) {
      const [onlyCandidate] = link.candidates;
      // A title is a weaker hint than a name, so the user has to agree with it.
      if (link.candidates.length === 1 && onlyCandidate && onlyCandidate.match !== 'title') {
        targets.set(link, onlyCandidate.file);
      }
      const setting = new Setting(modal.contentEl).setName(link.ref.original).setDesc(`${link.note.path}${link.ref.key === null ? `, line ${String(link.ref.line)}` : `, property ${link.ref.key}`}`);
      if (link.candidates.length === 0) {
        setting.controlEl.setText('No similar file');
        continue;
      }
      setting.addDropdown((dropdown) => {
        dropdown.addOption('', 'Do not change');
        for (const { file, match } of link.candidates) {
          dropdown.addOption(file.path, match === 'name' ? file.path : `${file.path} (by ${match})`);
        }
        dropdown.setValue(targets.get(link)?.path ?? '').onChange((path) => {
          const target = link.candidates.find((candidate) => candidate.file.path === path)?.file;
          if (target) {
            targets.set(link, target);
          } else {
            targets.delete(link);
          }
        });
      });
    }
    if (links.length > MAX_ROWS) {
      modal.contentEl.createEl('p', { text: `Showing the first ${String(MAX_ROWS)}. Run the command again for the rest.` });
    }
    addAnswerButtons(modal, 'Fix the chosen links', () => {
      answer(targets);
    });
  });
}

/** Shows a warning, and resolves when the user closes it. */
export async function showWarning(app: App, params: { paragraphs: readonly string[]; title: string }): Promise<void> {
  await ask(app, null, (modal, answer) => {
    modal.setTitle(params.title);
    for (const text of params.paragraphs) {
      modal.contentEl.createEl('p', { text });
    }
    modal.contentEl.createEl('p').createEl('a', { href: 'https://github.com/dy-sh/obsidian-consistent-attachments-and-links', text: 'How to use the plugin' });
    new Setting(modal.contentEl).addButton((button) => button.setButtonText('OK').setCta().onClick(() => {
      answer(null);
    }));
  });
}

function addAnswerButtons(modal: Modal, text: string, confirm: () => void): void {
  new Setting(modal.contentEl)
    .addButton((button) => button.setButtonText(text).setCta().onClick(confirm))
    .addButton((button) => button.setButtonText('Cancel').onClick(() => {
      modal.close();
    }));
}
