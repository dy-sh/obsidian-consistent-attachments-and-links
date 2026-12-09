import type { AbortSignalComponent } from '@mnaoumov/obsidian-lib/components/abort-signal-component';
import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { App } from 'obsidian';

import { getCaseInsensitiveFileIndex } from '@mnaoumov/obsidian-lib/case-insensitive-file-index';
import { CaseInsensitiveFileIndexComponent } from '@mnaoumov/obsidian-lib/components/case-insensitive-file-index-component';
import { LayoutReadyComponent } from '@mnaoumov/obsidian-lib/components/layout-ready-component';
import { getOrCreateFile } from '@mnaoumov/obsidian-lib/file-system';
import { appendCodeBlock } from '@mnaoumov/obsidian-lib/html-element';
import { t } from '@mnaoumov/obsidian-lib/i18n/i18n';
import { loop } from '@mnaoumov/obsidian-lib/loop';
import { ensureMetadataCacheReady } from '@mnaoumov/obsidian-lib/metadata-cache';
import { alert } from '@mnaoumov/obsidian-lib/modals/alert';
import {
  getInstalledPluginState,
  InstalledPluginState
} from '@mnaoumov/obsidian-lib/plugin/plugin-install-state';
import {
  createFolderSafe,
  getMarkdownFilesSorted
} from '@mnaoumov/obsidian-lib/vault';
import { invokeAsyncSafely } from '@mnaoumov/typescript-lib/async';
import { dirname } from '@mnaoumov/typescript-lib/path';
import {
  MarkdownView,
  setIcon
} from 'obsidian';

import type {
  HtmlProblemCheckResult,
  HtmlProblemHandler
} from '../html-problems/html-problem-handler.ts';
import type { MisplacedAttachmentHandler } from '../misplaced-attachments/misplaced-attachment-handler.ts';
import type { PathCompatibilityHandler } from '../path-compatibility/path-compatibility-handler.ts';
import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';

import { MisplacedAttachmentCheckResult } from '../misplaced-attachments/misplaced-attachment-handler.ts';
import { PathCompatibilityCheckResult } from '../path-compatibility/path-compatibility-handler.ts';
import {
  VAULT_CARETAKER_OPEN_PROBLEMS_COMMAND_ID,
  VAULT_CARETAKER_PLUGIN_ID,
  VAULT_CARETAKER_PLUGIN_NAME
} from '../sibling-plugins/vault-caretaker.ts';
import {
  ConsistencyCheckResult,
  LinksHandler
} from './links-handler.ts';

interface CheckNotesResults {
  readonly badEmbeds: ConsistencyCheckResult;
  readonly badFrontmatterLinks: ConsistencyCheckResult;
  readonly badLinks: ConsistencyCheckResult;
  readonly htmlProblems: HtmlProblemCheckResult;
  readonly misplacedAttachments: MisplacedAttachmentCheckResult;
}

interface ConsistentAttachmentsAndLinksComponentConstructorParams {
  readonly abortSignalComponent: AbortSignalComponent;
  readonly app: App;
  readonly htmlProblemHandler: HtmlProblemHandler;
  readonly linksHandler: LinksHandler;
  readonly misplacedAttachmentHandler: MisplacedAttachmentHandler;
  readonly pathCompatibilityHandler: PathCompatibilityHandler;
  readonly pluginNoticeComponent: PluginNoticeComponent;
  readonly pluginSettingsComponent: PluginSettingsComponent;
}

export class ConsistentAttachmentsAndLinksComponent extends LayoutReadyComponent {
  private readonly abortSignalComponent: AbortSignalComponent;
  private readonly htmlProblemHandler: HtmlProblemHandler;
  private readonly linksHandler: LinksHandler;
  private readonly misplacedAttachmentHandler: MisplacedAttachmentHandler;
  private readonly pathCompatibilityHandler: PathCompatibilityHandler;
  private readonly pluginNoticeComponent: PluginNoticeComponent;
  private readonly pluginSettingsComponent: PluginSettingsComponent;

  public constructor(params: ConsistentAttachmentsAndLinksComponentConstructorParams) {
    super(params.app);
    this.abortSignalComponent = params.abortSignalComponent;
    this.htmlProblemHandler = params.htmlProblemHandler;
    this.linksHandler = params.linksHandler;
    this.misplacedAttachmentHandler = params.misplacedAttachmentHandler;
    this.pathCompatibilityHandler = params.pathCompatibilityHandler;
    this.pluginNoticeComponent = params.pluginNoticeComponent;
    this.pluginSettingsComponent = params.pluginSettingsComponent;
  }

  public async checkConsistency(): Promise<void> {
    // The command can run at startup: `obsidian command id=...` from the CLI starts Obsidian and runs it at once.
    // A vault-wide walk then competes with Obsidian's first index for the main thread and the disk, and judges
    // links against a cache that is still empty, so it waits for that index to finish first.
    await ensureMetadataCacheReady(this.app);
    await this.saveAllOpenNotes();

    const badLinks = new ConsistencyCheckResult('Bad links');
    const badEmbeds = new ConsistencyCheckResult('Bad embeds');
    const badFrontmatterLinks = new ConsistencyCheckResult('Bad frontmatter links');
    // Filled by the same walk as the three buckets above: it judges references, and only the ones that
    // resolved, so `LinksHandler` is the one place that has both the reference and its target.
    const misplacedAttachments = new MisplacedAttachmentCheckResult(this.pluginSettingsComponent.settings.externalAttachmentLinkMode);
    // Filled by the same walk, but from `Advanced Metadata Cache`'s shared index: it reads no note itself.
    const htmlProblems = this.htmlProblemHandler.createResult();

    // The walk asks for every referencing note's attachment folder, and on a case-insensitive adapter that is a
    // case-insensitive lookup of a folder that usually does not exist (`!!files/<note>`). Obsidian answers such a
    // MISS by scanning the whole vault, which made the lookup 92% of the walk on a 37,000-note vault without
    // `Custom Attachment Location`. The library's opt-in index answers it in O(1). It is installed only for the
    // walk, and only when nobody else installed one, so this plugin never replaces or removes another's index.
    const caseInsensitiveFileIndexComponent = getCaseInsensitiveFileIndex(this.app)
      ? null
      : this.addChild(new CaseInsensitiveFileIndexComponent(this.app));
    try {
      await this.checkNotes({ badEmbeds, badFrontmatterLinks, badLinks, htmlProblems, misplacedAttachments });
    } finally {
      if (caseInsensitiveFileIndexComponent) {
        this.removeChild(caseInsensitiveFileIndexComponent);
      }
    }

    const notePath = this.pluginSettingsComponent.settings.consistencyReportFile;

    // Walks files and folders rather than notes, and reads no file content, so it is its own pass rather
    // than a fourth result filled by the loop above.
    const pathCompatibility = new PathCompatibilityCheckResult();
    this.pathCompatibilityHandler.check(pathCompatibility);

    // With `Vault Caretaker` enabled, the same findings are live in its view. The report is still written, as a
    // shareable record, but its first line and a notice point there.
    const isVaultProblemsEnabled = this.isVaultProblemsEnabled();
    const pointer = isVaultProblemsEnabled ? t(($) => $.vaultProblems.report.pointer) : '';
    const text = pointer + [badLinks, badEmbeds, badFrontmatterLinks, htmlProblems, pathCompatibility, misplacedAttachments]
      .map((result) => result.toString(this.app, notePath))
      .join('');
    await createFolderSafe(this.app, dirname(notePath));
    const note = await getOrCreateFile(this.app, notePath);
    await this.app.vault.modify(note, text);

    let isFileOpened = false;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.getDisplayText() !== '' && notePath.startsWith(leaf.getDisplayText())) {
        isFileOpened = true;
      }
    });

    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- Can change in await calls.
    if (!isFileOpened) {
      await this.app.workspace.openLinkText(notePath, '/', false);
    }

    if (isVaultProblemsEnabled) {
      this.showVaultProblemsNotice();
    }
  }

  public async fixIncompatiblePaths(): Promise<void> {
    await this.pathCompatibilityHandler.fix();
  }

  protected override onLayoutReady(): void {
    invokeAsyncSafely(() => this.showBackupWarning());
  }

  private async checkNotes(results: CheckNotesResults): Promise<void> {
    const {
      badEmbeds,
      badFrontmatterLinks,
      badLinks,
      htmlProblems,
      misplacedAttachments
    } = results;
    await loop({
      abortSignal: this.abortSignalComponent.abortSignal,
      buildNoticeMessage: ({ item, iterationString }) => `Checking note ${iterationString} - ${item.path}`,
      // Never the report itself: see `isConsistencyReportPath`.
      items: getMarkdownFilesSorted(this.app).filter((note) => !this.pluginSettingsComponent.settings.isConsistencyReportPath(note.path)),
      pluginNoticeComponent: this.pluginNoticeComponent,
      processItem: async (note) => {
        await this.linksHandler.checkConsistency({
          badEmbeds,
          badFrontmatterLinks,
          badLinks,
          misplacedAttachmentHandler: this.misplacedAttachmentHandler,
          misplacedAttachments,
          note
        });
        await this.htmlProblemHandler.check({ htmlProblems, notePath: note.path });
      },
      progressBarTitle: 'Checking vault consistency...',
      shouldContinueOnError: true,
      shouldShowProgressBar: true
    });
  }

  /**
   * Enabled, not merely installed: a disabled plugin has no command to run.
   */
  private isVaultProblemsEnabled(): boolean {
    return getInstalledPluginState({ app: this.app, pluginId: VAULT_CARETAKER_PLUGIN_ID }) === InstalledPluginState.Enabled;
  }

  private async saveAllOpenNotes(): Promise<void> {
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      if (leaf.view instanceof MarkdownView) {
        await leaf.view.save();
      }
    }
  }

  private async showBackupWarning(): Promise<void> {
    if (!this.pluginSettingsComponent.settings.shouldShowBackupWarning) {
      return;
    }

    await alert({
      app: this.app,
      message: createFragment((f) => {
        f.createDiv({ cls: 'community-modal-readme' }, (wrapper) => {
          wrapper.appendText('The ');
          appendCodeBlock(wrapper, 'Fix incompatible paths');
          wrapper.appendText(' command of ');
          appendCodeBlock(wrapper, 'Consistent Attachments and Links');
          wrapper.appendText(' renames files and folders across your whole vault.');
          wrapper.createEl('br');
          wrapper.appendText('It is ');
          wrapper.createEl('strong', { text: 'STRONGLY' });
          wrapper.appendText(' recommended to backup your vault before running it.');
          wrapper.createEl('br');
          wrapper.createEl('a', { href: 'https://github.com/dy-sh/obsidian-consistent-attachments-and-links?tab=readme-ov-file', text: 'Read more' });
          wrapper.appendText(' about how to use the plugin.');
          wrapper.createEl('br');
          wrapper.appendText('This warning will not appear again.');
        });
      }),
      title: createFragment((f) => {
        setIcon(f.createSpan(), 'triangle-alert');
        f.appendText(' ');
        appendCodeBlock(f, 'Consistent Attachments and Links');
      })
    });

    await this.pluginSettingsComponent.editAndSave((settings) => {
      settings.shouldShowBackupWarning = false;
    });
  }

  private showVaultProblemsNotice(): void {
    this.pluginNoticeComponent.showNotice(createFragment((f) => {
      appendCodeBlock(f, VAULT_CARETAKER_PLUGIN_NAME);
      f.appendText(t(($) => $.vaultProblems.notice.message));
      f.createEl('br');
      f.createEl('button', { text: t(($) => $.vaultProblems.notice.openProblems) }, (button) => {
        button.addEventListener('click', () => {
          this.app.commands.executeCommandById(VAULT_CARETAKER_OPEN_PROBLEMS_COMMAND_ID);
        });
      });
    }));
  }
}
