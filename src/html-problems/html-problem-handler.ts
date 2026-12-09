/**
 * @file
 *
 * The report's `HTML problems` section: tags Obsidian does not know, tags its sanitizer changes or removes when it
 * renders a note, and resource tags (`<img>`, `<audio>`, `<video>`, `<source>`) whose `src` points at a vault file
 * that does not exist.
 *
 * Nothing here parses Markdown or HTML. `Advanced Metadata Cache` keeps one shared, persisted index of each note's
 * HTML candidates and validates them through Obsidian's own `sanitizeHTMLToDom`, so the verdict is the running
 * Obsidian's rather than a blacklist kept here, and a note whose content has not changed is not re-read. Without
 * that plugin, or with its opt-in `HTML` module off, the section says it did not check rather than reporting
 * nothing, because an empty section would read as a clean vault.
 *
 * A resource `src` is read and resolved by `@mnaoumov/obsidian-lib/html-resource-references`, the reading view's own
 * rule, which `Vault Caretaker` shares: a note-relative, vault-rooted or bare-name `src` resolves like a wikilink's
 * path, and an external one (`https:`, `data:`) is never judged.
 *
 * It only reports. A candidate is lexical, so it can be a false positive in an unusual Markdown construct, and
 * deleting markup on a candidate's word would lose content. `Fix broken links` does not offer a missing `src`,
 * because its path rewriter splices link syntax, not HTML attributes.
 */

import type { App } from 'obsidian';

import { getFileOrNull } from '@mnaoumov/obsidian-lib/file-system';
import {
  getHtmlResourceSrc,
  resolveHtmlResourceSrc
} from '@mnaoumov/obsidian-lib/html-resource-references';
import { t } from '@mnaoumov/obsidian-lib/i18n/i18n';
import { generateMarkdownLink } from '@mnaoumov/obsidian-lib/link';
import { findPluginApi } from '@mnaoumov/obsidian-lib/plugin/plugin-api';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';
import type {
  AdvancedMetadataCacheHtmlApi,
  HtmlDiagnostic,
  HtmlRange
} from '../sibling-plugins/advanced-metadata-cache.ts';

import {
  countFindings,
  formatReportCallout,
  formatReportHeading
} from '../consistency-check/report-callout.ts';
import { ReportEntryBudget } from '../consistency-check/report-entry-budget.ts';
import {
  ADVANCED_METADATA_CACHE_HTML_API_VERSION_RANGE,
  ADVANCED_METADATA_CACHE_PLUGIN_ID
} from '../sibling-plugins/advanced-metadata-cache.ts';

/**
 * One finding of the section: a provider diagnostic, or a resource tag whose `src` is missing.
 */
export type HtmlProblem = HtmlDiagnostic | MissingHtmlResource;

/**
 * A resource tag whose vault `src` resolves to no file, as the reading view would leave it.
 */
export interface MissingHtmlResource {
  /**
   * Always `missing`.
   */
  readonly kind: 'missing';

  /**
   * The linkpath the reading view looked up, after decoding.
   */
  readonly linkpath: string;

  /**
   * The exact tag and its original position.
   */
  readonly range: HtmlRange;
}

interface HtmlProblemHandlerCheckParams {
  readonly htmlProblems: HtmlProblemCheckResult;
  readonly notePath: string;
}

interface HtmlProblemHandlerConstructorParams {
  readonly app: App;
  readonly pluginSettingsComponent: PluginSettingsComponent;
}

/**
 * The tags whose `src` the reading view resolves in the vault. An `<iframe>` is not one of them.
 */
const RESOURCE_TAG_NAMES = new Set<null | string>(['audio', 'img', 'source', 'video']);

/**
 * The section's findings: problems by note, and how many notes the provider could not answer for.
 */
export class HtmlProblemCheckResult extends Map<string, HtmlProblem[]> {
  /**
   * How many notes the provider answered `null` for: its module is off, or the note is still being indexed.
   *
   * @returns The count.
   */
  public get uncheckedNoteCount(): number {
    return this._uncheckedNoteCount;
  }

  private _uncheckedNoteCount = 0;

  /**
   * @param api - The provider's API for the whole walk, or `null` when it is not there.
   */
  public constructor(public readonly api: AdvancedMetadataCacheHtmlApi | null) {
    super();
  }

  public add(notePath: string, problems: readonly HtmlProblem[]): void {
    if (problems.length === 0) {
      return;
    }

    const sorted = [...problems].sort((a, b) => a.range.position.start.offset - b.range.position.start.offset || a.kind.localeCompare(b.kind));
    this.set(notePath, [...(this.get(notePath) ?? []), ...sorted]);
  }

  public markUnchecked(): void {
    this._uncheckedNoteCount++;
  }

  public override toString(app: App, reportPath: string): string {
    const title = t(($) => $.htmlProblems.report.title);

    if (!this.api) {
      return `# ${title}\n${t(($) => $.htmlProblems.report.unavailable)}\n\n`;
    }

    const notChecked = this._uncheckedNoteCount === 0
      ? ''
      : `${t(($) => $.htmlProblems.report.notChecked, { noteCount: String(this._uncheckedNoteCount) })}\n\n`;

    if (this.size === 0) {
      return `# ${title}\n${t(($) => $.htmlProblems.report.noProblems)}\n\n${notChecked}`;
    }

    let $string = `${formatReportHeading(title, countFindings(this.values()), this.size)}\n`;
    const budget = new ReportEntryBudget();
    for (const [notePath, problems] of this) {
      if (budget.isExhausted) {
        budget.omit(problems.length);
        continue;
      }

      const note = getFileOrNull({ app, pathOrFile: notePath });
      if (!note) {
        continue;
      }

      const lines: string[] = [];
      for (const problem of problems) {
        if (budget.take()) {
          lines.push(`- ${describeProblem(problem)}`);
        }
      }
      $string += formatReportCallout(generateMarkdownLink({ app, sourcePathOrFile: reportPath, targetPathOrFile: note }), problems.length, lines);
    }

    return `${$string}${budget.describeOmission()}${notChecked}`;
  }
}

/**
 * Asks `Advanced Metadata Cache` for each note's HTML diagnostics and resource tags, and resolves each resource `src`.
 */
export class HtmlProblemHandler {
  private readonly app: App;
  private readonly pluginSettingsComponent: PluginSettingsComponent;

  public constructor(params: HtmlProblemHandlerConstructorParams) {
    this.app = params.app;
    this.pluginSettingsComponent = params.pluginSettingsComponent;
  }

  public async check(params: HtmlProblemHandlerCheckParams): Promise<void> {
    const { htmlProblems, notePath } = params;
    const { api } = htmlProblems;

    if (!api || this.pluginSettingsComponent.settings.isPathIgnored(notePath)) {
      return;
    }

    const diagnostics = await api.getHtmlDiagnosticsSafe(notePath);

    if (diagnostics === null) {
      htmlProblems.markUnchecked();
      return;
    }

    const ranges = await api.getHtmlRangesSafe(notePath);

    if (ranges === null) {
      // An edit landed between the two reads: the diagnostics stand, but the resource tags were not checked.
      htmlProblems.add(notePath, diagnostics);
      htmlProblems.markUnchecked();
      return;
    }

    htmlProblems.add(notePath, [...diagnostics, ...this.findMissingResources(notePath, ranges)]);
  }

  /**
   * A result for one walk. The provider is looked up once, so a plugin enabled or disabled mid-walk cannot make
   * part of the section answer one way and part the other.
   *
   * @returns The empty result.
   */
  public createResult(): HtmlProblemCheckResult {
    return new HtmlProblemCheckResult(findHtmlApi());
  }

  private findMissingResources(notePath: string, ranges: readonly HtmlRange[]): MissingHtmlResource[] {
    const missing: MissingHtmlResource[] = [];

    for (const range of ranges) {
      // A block contains its own tag ranges, so only the tags are read, and a tag is never judged twice.
      if (range.kind !== 'tag' || range.isClosing || range.namespace !== 'html' || !RESOURCE_TAG_NAMES.has(range.tagName)) {
        continue;
      }

      const src = getHtmlResourceSrc(range.html);
      if (src === null) {
        continue;
      }

      const resolution = resolveHtmlResourceSrc({ app: this.app, sourcePath: notePath, src });
      if (resolution.isVaultReference && !resolution.file) {
        missing.push({ kind: 'missing', linkpath: resolution.linkpath, range });
      }
    }

    return missing;
  }
}

function describeProblem(problem: HtmlProblem): string {
  const params = {
    // A code span renders a line break as a space anyway, and a break kept here would end the list item:
    // A continuation line that opens `# ` would become a heading.
    html: toCodeSpanText(problem.range.html),
    line: String(problem.range.position.start.line + 1)
  };

  if (problem.kind === 'missing') {
    return t(($) => $.htmlProblems.report.missing, { ...params, linkpath: toCodeSpanText(problem.linkpath) });
  }

  return problem.kind === 'unknown'
    ? t(($) => $.htmlProblems.report.unknown, params)
    : t(($) => $.htmlProblems.report.sanitized, params);
}

function findHtmlApi(): AdvancedMetadataCacheHtmlApi | null {
  try {
    return findPluginApi<AdvancedMetadataCacheHtmlApi>({
      apiVersionRange: ADVANCED_METADATA_CACHE_HTML_API_VERSION_RANGE,
      pluginId: ADVANCED_METADATA_CACHE_PLUGIN_ID
    });
  } catch {
    // A revoked registry record throws on access: treat it as absent rather than failing the whole report.
    return null;
  }
}

function toCodeSpanText(text: string): string {
  return text.replaceAll('`', '\'').replaceAll(/[ \t]*\r?\n[ \t]*/gu, ' ');
}
