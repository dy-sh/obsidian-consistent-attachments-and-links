import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  afterAll,
  describe,
  expect,
  it
} from 'vitest';

/*
 * Pins the plugin's one job in a real Obsidian: on load it points to `Vault Caretaker`, and once that
 * successor is enabled it asks to be removed, with exactly one button, uninstall.
 *
 * The successor is a stub plugin written into the temporary vault under the real id, so the test never reaches
 * the community registry. The uninstall button is not clicked, because removing the plugin under test from the
 * shared vault would take every later suite with it.
 */

const SCENARIO_TIMEOUT_IN_MS = 120_000;

interface NoticeContent {
  readonly buttonTexts: string[];
  // The code marks outside the buttons.
  readonly codeTexts: string[];
  readonly text: string;
}

type Step = 'removeSuccessor' | 'showSuccessorEnabledNotice' | 'showSuggestionNotice';

async function runStep(step: Step): Promise<NoticeContent> {
  return await evalInObsidian({
    async callback({ app, lib: { waitUntil }, STEP: currentStep }): Promise<NoticeContent> {
      const PLUGIN_ID = 'consistent-attachments-and-links';
      const SUCCESSOR_PLUGIN_ID = 'vault-caretaker';
      const WAIT_TIMEOUT_IN_MS = 5000;
      const successorFolder = `${app.vault.configDir}/plugins/${SUCCESSOR_PLUGIN_ID}`;

      function findNotice(fragment: string): HTMLElement | null {
        return [...document.querySelectorAll<HTMLElement>('.notice')].find((noticeEl) => noticeEl.textContent.includes(fragment)) ?? null;
      }

      function readNotice(noticeEl: HTMLElement): NoticeContent {
        return {
          buttonTexts: [...noticeEl.querySelectorAll('button')].map((buttonEl) => buttonEl.textContent),
          codeTexts: [...noticeEl.querySelectorAll('code')]
            .filter((codeEl) => codeEl.closest('button') === null)
            .map((codeEl) => codeEl.textContent),
          text: noticeEl.textContent
        };
      }

      async function reloadPlugin(): Promise<void> {
        for (const noticeEl of document.querySelectorAll('.notice')) {
          noticeEl.remove();
        }
        await app.plugins.disablePlugin(PLUGIN_ID);
        await app.plugins.enablePlugin(PLUGIN_ID);
      }

      async function waitForNotice(fragment: string): Promise<HTMLElement> {
        await waitUntil({
          message: `a notice containing "${fragment}"`,
          predicate: () => findNotice(fragment) !== null,
          timeoutInMilliseconds: WAIT_TIMEOUT_IN_MS
        });
        const noticeEl = findNotice(fragment);
        if (noticeEl === null) {
          throw new Error(`No notice containing "${fragment}".`);
        }
        return noticeEl;
      }

      switch (currentStep) {
        case 'removeSuccessor': {
          await app.plugins.disablePluginAndSave(SUCCESSOR_PLUGIN_ID);
          if (await app.vault.adapter.exists(successorFolder)) {
            await app.vault.adapter.rmdir(successorFolder, true);
          }
          await app.plugins.loadManifests();
          if (!app.plugins.enabledPlugins.has(PLUGIN_ID)) {
            await app.plugins.enablePluginAndSave(PLUGIN_ID);
          }
          return { buttonTexts: [], codeTexts: [], text: '' };
        }
        case 'showSuccessorEnabledNotice': {
          await app.vault.adapter.mkdir(successorFolder);
          await app.vault.adapter.write(
            `${successorFolder}/manifest.json`,
            JSON.stringify({
              author: 'test',
              description: 'Stub of the successor plugin.',
              id: SUCCESSOR_PLUGIN_ID,
              minAppVersion: '0.15.0',
              name: 'Vault Caretaker',
              version: '0.0.1'
            })
          );
          await app.vault.adapter.write(`${successorFolder}/main.js`, 'module.exports = class extends require(\'obsidian\').Plugin {};');
          await app.plugins.loadManifests();
          // `AndSave`, because the successor counts as enabled only once it is in the saved `enabledPlugins` set.
          await app.plugins.enablePluginAndSave(SUCCESSOR_PLUGIN_ID);
          await reloadPlugin();

          const noticeEl = await waitForNotice('is enabled and replaces');
          return readNotice(noticeEl);
        }
        case 'showSuggestionNotice': {
          await reloadPlugin();
          const noticeEl = await waitForNotice('Vault Caretaker replaced it');
          return readNotice(noticeEl);
        }
        default: {
          throw new Error(`Unknown step: ${String(currentStep)}`);
        }
      }
    },
    input: {
      STEP: step
    },
    vaultPath: getTemporaryVault().path
  });
}

describe('successor notice', () => {
  afterAll(async () => {
    await runStep('removeSuccessor');
  }, SCENARIO_TIMEOUT_IN_MS);

  it('suggests installing Vault Caretaker while it is not installed', async () => {
    const result = await runStep('showSuggestionNotice');

    expect(result.text).toContain(
      'Consistent Attachments and Links no longer does anything: Vault Caretaker replaced it and offers to import its settings when it first starts.'
        + ' Install it, import them, then uninstall Consistent Attachments and Links.'
    );
    // The first mark is the suggestion's own header naming this plugin; the other three are the reason's.
    expect(result.codeTexts).toEqual(['Consistent Attachments and Links', 'Consistent Attachments and Links', 'Vault Caretaker', 'Consistent Attachments and Links']);
  }, SCENARIO_TIMEOUT_IN_MS);

  it('asks to be removed, with only uninstall, once Vault Caretaker is enabled', async () => {
    const result = await runStep('showSuccessorEnabledNotice');

    expect(result.text).toContain(
      'Vault Caretaker is enabled and replaces Consistent Attachments and Links, which no longer does anything.'
        + ' Uninstall it.'
    );
    // The first mark is the notice's own header naming this plugin.
    expect(result.codeTexts).toEqual(['Consistent Attachments and Links', 'Vault Caretaker', 'Consistent Attachments and Links']);
    expect(result.buttonTexts).toEqual(['Uninstall']);
  }, SCENARIO_TIMEOUT_IN_MS);
});
