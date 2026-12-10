/**
 * @file
 *
 * Produces the desktop screenshots of the README and the community-store listing, driving a real Obsidian
 * and writing `images/screenshots/screenshot-desktop-N.png`.
 *
 * The plugin has one job, pointing to its successor, so the frames are its two notices: the suggestion shown
 * while `Vault Caretaker` is not enabled, and the request to be removed once it is. The successor is
 * a stub plugin written into the temporary vault under the real id, as in
 * `successor-notice.desktop.integration.test.ts`.
 */

import type { WorkspaceSidedock } from 'obsidian';

import {
  mkdirSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import {
  applyObsidianTheme,
  captureObsidianScreenshot,
  evalInObsidian,
  labelScreenshot,
  readPngDimensions
} from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeAll,
  describe,
  expect,
  it
} from 'vitest';

interface ShootParams {
  readonly caption: string;
  readonly index: number;
}

const WIDTH_IN_PIXELS = 1200;
const HEIGHT_IN_PIXELS = 800;
const SCENARIO_TIMEOUT_IN_MILLISECONDS = 120_000;

const PLUGIN_ID = 'consistent-attachments-and-links';
const SUCCESSOR_PLUGIN_ID = 'vault-caretaker';
const SUBJECT_NOTE_PATH = 'Website redesign.md';

const IMAGES_DIRECTORY = join(process.cwd(), 'images', 'screenshots');

beforeAll(async () => {
  const vault = getTemporaryVault();

  vault.populate({
    [SUBJECT_NOTE_PATH]: '# Website redesign\n\n'
      + 'The plan for the new site, linked from every weekly review.\n\n'
      + '- [x] Collect what the old pages get wrong\n'
      + '- [x] Agree on the new page structure\n'
      + '- [ ] Draft the landing page\n'
      + '- [ ] Move the old posts over\n'
  });
  await vault.syncToDevice();

  await applyObsidianTheme({ theme: 'dark', vaultPath: vaultPath() });

  await evalInObsidian({
    async callback({ app, lib: { useVaultConfig, waitUntil }, subjectNotePath }) {
      const SETTLE_TIMEOUT_IN_MILLISECONDS = 20_000;

      await waitUntil({
        message: 'the staged note to appear in the vault',
        predicate: () => Boolean(app.vault.getFileByPath(subjectNotePath)),
        timeoutInMilliseconds: SETTLE_TIMEOUT_IN_MILLISECONDS
      });

      app.workspace.leftSplit.collapse();
      (app.workspace.rightSplit as WorkspaceSidedock).setSize(0);
      app.workspace.rightSplit.collapse();

      // The note opens with its own `# H1`, so the inline title doubles it. Set through the harness rather than
      // `vault.setConfig`, so a late `vault.reloadConfig` cannot undo it before the shots.
      await useVaultConfig({ values: { showInlineTitle: false } });
      app.updateInlineTitleDisplay();

      const leaf = app.workspace.getLeaf(false);
      await leaf.setViewState({
        state: { file: subjectNotePath, mode: 'preview' },
        type: 'markdown'
      });
    },
    input: { subjectNotePath: SUBJECT_NOTE_PATH },
    vaultPath: vaultPath()
  });
}, SCENARIO_TIMEOUT_IN_MILLISECONDS);

describe('desktop store screenshots', () => {
  it('1 - the suggestion while the successor is not installed', async () => {
    await showNotice('Vault Caretaker replaced it');
    await shoot({ caption: 'Points you to its successor', index: 1 });
  }, SCENARIO_TIMEOUT_IN_MILLISECONDS);

  it('2 - the request to be removed once the successor is enabled', async () => {
    await enableSuccessor();
    await showNotice('is enabled and replaces');
    await shoot({ caption: 'Once the successor is enabled, asks to be removed', index: 2 });
  }, SCENARIO_TIMEOUT_IN_MILLISECONDS);
});

/**
 * Writes the stub successor into the vault and enables it.
 */
async function enableSuccessor(): Promise<void> {
  await evalInObsidian({
    async callback({ app, successorPluginId }) {
      const successorFolder = `${app.vault.configDir}/plugins/${successorPluginId}`;
      await app.vault.adapter.mkdir(successorFolder);
      await app.vault.adapter.write(
        `${successorFolder}/manifest.json`,
        JSON.stringify({
          author: 'test',
          description: 'Stub of the successor plugin.',
          id: successorPluginId,
          minAppVersion: '0.15.0',
          name: 'Vault Caretaker',
          version: '0.0.1'
        })
      );
      await app.vault.adapter.write(`${successorFolder}/main.js`, 'module.exports = class extends require(\'obsidian\').Plugin {};');
      await app.plugins.loadManifests();
      // `AndSave`, because the successor counts as enabled only once it is in the saved `enabledPlugins` set.
      await app.plugins.enablePluginAndSave(successorPluginId);
    },
    input: { successorPluginId: SUCCESSOR_PLUGIN_ID },
    vaultPath: vaultPath()
  });
}

/**
 * Captures the window, captions it, and writes it as `images/screenshots/screenshot-desktop-<index>.png`.
 *
 * @param params - The listing position and the caption drawn across the bottom of the frame.
 */
async function shoot(params: ShootParams): Promise<void> {
  const bytes = await captureObsidianScreenshot({
    heightInPixels: HEIGHT_IN_PIXELS,
    vaultPath: vaultPath(),
    widthInPixels: WIDTH_IN_PIXELS
  });

  const labeled = await labelScreenshot(bytes, { text: params.caption });

  expect(readPngDimensions(labeled)).toStrictEqual({
    heightInPixels: HEIGHT_IN_PIXELS,
    widthInPixels: WIDTH_IN_PIXELS
  });

  mkdirSync(IMAGES_DIRECTORY, { recursive: true });
  writeFileSync(join(IMAGES_DIRECTORY, `screenshot-desktop-${String(params.index)}.png`), labeled);
}

/**
 * Reloads the plugin with no other notice on screen and waits until the notice it shows has settled.
 *
 * @param fragment - The text the notice has to contain.
 */
async function showNotice(fragment: string): Promise<void> {
  await evalInObsidian({
    async callback({ app, lib: { waitUntil }, noticeText, pluginId }) {
      const NOTICE_TIMEOUT_IN_MILLISECONDS = 15_000;
      const SETTLE_DELAY_IN_MILLISECONDS = 900;

      for (const noticeEl of document.querySelectorAll('.notice')) {
        noticeEl.remove();
      }
      await app.plugins.disablePlugin(pluginId);
      await app.plugins.enablePlugin(pluginId);

      await waitUntil({
        message: `a settled notice containing "${noticeText}"`,
        predicate: () => {
          const noticeEl = [...document.querySelectorAll<HTMLElement>('.notice')].find((el) => el.textContent.includes(noticeText));
          return noticeEl?.getAnimations({ subtree: true }).length === 0;
        },
        timeoutInMilliseconds: NOTICE_TIMEOUT_IN_MILLISECONDS
      });

      await sleep(SETTLE_DELAY_IN_MILLISECONDS);
    },
    input: { noticeText: fragment, pluginId: PLUGIN_ID },
    vaultPath: vaultPath()
  });
}

function vaultPath(): string {
  return getTemporaryVault().path;
}
