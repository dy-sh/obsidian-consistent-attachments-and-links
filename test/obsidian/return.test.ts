import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ObsidianHarness } from '../obsidian-harness.ts';
import { createHelpers, type Helpers } from './helpers.ts';

const ID = 'consistent-attachments-and-links';
const DATA = `.obsidian/plugins/${ID}/data.json`;
/** Notices of this plugin only: Obsidian may show its own. */
const GET_NOTICES = 'return [...document.querySelectorAll(".consistent-attachments-notice")].map((el) => el.textContent);';
const RELOAD = `await app.plugins.disablePlugin("${ID}"); await app.plugins.enablePlugin("${ID}"); await new Promise((r) => setTimeout(r, 700));`;

let harness: ObsidianHarness;
let h: Helpers;

beforeAll(async () => {
  harness = await ObsidianHarness.start({
    files: { 'n.md': 'x' },
    pluginData: {
      excludePaths: ['private'],
      isVaultCaretakerSuggestionDeclined: true,
      proposedRenameDeleteSettings: { shouldHandleDeletions: true },
      sidecarNoteNamePattern: '{{fileName}}.md'
    }
  });
  h = createHelpers(harness);
});

afterAll(async () => {
  await harness.stop();
});

describe('coming from versions 4 to 6', () => {
  it('says once that the plugin works again, and keeps the settings', async () => {
    await h.wait(500);
    const notices = await harness.run<string[]>(GET_NOTICES);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain('works on its own again');
    expect(notices[0]).not.toContain('is enabled');
    expect(JSON.parse(await h.read(DATA))).toEqual({
      excludePaths: ['private'],
      isVaultCaretakerSuggestionDeclined: true,
      proposedRenameDeleteSettings: { shouldHandleDeletions: true },
      shouldShowBackupWarning: false,
      sidecarNoteNamePattern: '{{fileName}}.md',
      wasReturnNoticeShown: true
    });
  });

  it('opens the settings from the notice, which then closes', async () => {
    const [tab, count] = await harness.run<[string, number]>(`document.querySelector('.consistent-attachments-notice button').click(); await new Promise((r) => setTimeout(r, 1000));
      const result = [app.setting.activeTab?.id, document.querySelectorAll('.consistent-attachments-notice').length]; app.setting.close(); return result;`);
    expect([tab, count]).toEqual([ID, 0]);
  });

  it('does not say it again, also after the settings are saved', async () => {
    expect(await harness.run(RELOAD + GET_NOTICES)).toEqual([]);
    await harness.run(`await app.plugins.plugins["${ID}"].saveSettings();`);
    expect(await harness.run(RELOAD + GET_NOTICES)).toEqual([]);
    expect(JSON.parse(await h.read(DATA))).toMatchObject({ excludePaths: ['private'], shouldDeleteAttachmentsWithNote: true });
  });

  it('explains what happens while the other plugin is enabled', async () => {
    const notices = await harness.run<string[]>(`app.plugins.enabledPlugins.add('advanced-rename-and-delete-handler');
      await app.vault.adapter.write('${DATA}', '{"isVaultCaretakerSuggestionDeclined":false,"shouldShowBackupWarning":false}'); ${RELOAD}
      app.plugins.enabledPlugins.delete('advanced-rename-and-delete-handler'); ${GET_NOTICES}`);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain('is enabled, so this plugin leaves moves and deletions to it');
  });
});
