import type { SettingsData } from '../../src/settings.ts';
import type { ObsidianHarness } from '../obsidian-harness.ts';

const PLUGIN = 'app.plugins.plugins["consistent-attachments-and-links"]';

export interface Helpers {
  /** Runs a command and waits for it. `answers` are the buttons to press in the windows it opens, one after another. */
  command(id: string, answers?: readonly string[]): Promise<void>;
  exists(path: string): Promise<boolean>;
  list(folder: string): Promise<string[]>;
  move(from: string, to: string): Promise<void>;
  open(path: string): Promise<void>;
  read(path: string): Promise<string>;
  set(settings: Partial<SettingsData>): Promise<void>;
  wait(milliseconds: number): Promise<void>;
}

export function createHelpers(harness: ObsidianHarness): Helpers {
  const text = JSON.stringify;
  // Obsidian indexes edited notes a moment later, and the next step needs that index.
  const settle = `await ${PLUGIN}?.context.enqueue(async () => {}); await new Promise((r) => setTimeout(r, 400));`;
  return {
    async command(id, answers = []) {
      await harness.run(`
        app.commands.executeCommandById("consistent-attachments-and-links:${id}");
        for (const answer of ${text(answers)}) {
          let button;
          for (let i = 0; i < 50 && !button; i++) {
            await new Promise((r) => setTimeout(r, 100));
            button = [...document.querySelectorAll('.modal button')].find((el) => el.textContent === answer);
          }
          if (!button) throw new Error('No button ' + answer);
          button.click();
        }
        ${settle}`);
    },
    exists: (path) => harness.run(`return await app.vault.adapter.exists(${text(path)})`),
    list: (folder) => harness.run(`return app.vault.getFiles().map((f) => f.path).filter((p) => p.startsWith(${text(`${folder}/`)})).sort()`),
    async move(from, to) {
      await harness.run(`
        const folder = ${text(to.includes('/') ? to.slice(0, to.lastIndexOf('/')) : '')};
        if (folder && !app.vault.getFolderByPath(folder)) await app.vault.createFolder(folder);
        await app.fileManager.renameFile(app.vault.getAbstractFileByPath(${text(from)}), ${text(to)});
        ${settle}`);
    },
    async open(path) {
      await harness.run(`await app.workspace.getLeaf(false).openFile(app.vault.getFileByPath(${text(path)})); await new Promise((r) => setTimeout(r, 200));`);
    },
    read: (path) => harness.run(`return await app.vault.adapter.read(${text(path)})`),
    async set(settings) {
      await harness.run(`const s = ${PLUGIN}.context.settings; Object.assign(s.data, ${text(settings)}); s.refresh();`);
    },
    wait: (milliseconds) => harness.run(`await new Promise((r) => setTimeout(r, ${String(milliseconds)}))`)
  };
}
