import type {
  App,
  TFile
} from 'obsidian';

import { getFileOrNull } from '@mnaoumov/obsidian-lib/file-system';
import { initI18N } from '@mnaoumov/obsidian-lib/i18n/i18n';
import { generateMarkdownLink } from '@mnaoumov/obsidian-lib/link';
import { findPluginApi } from '@mnaoumov/obsidian-lib/plugin/plugin-api';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';
import type {
  AdvancedMetadataCacheHtmlApi,
  HtmlDiagnostic,
  HtmlRange
} from '../sibling-plugins/advanced-metadata-cache.ts';

vi.mock('@mnaoumov/obsidian-lib/plugin/plugin-api', () => ({ findPluginApi: vi.fn() }));

vi.mock('@mnaoumov/obsidian-lib/file-system', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mnaoumov/obsidian-lib/file-system')>()),
  getFileOrNull: vi.fn()
}));

vi.mock('@mnaoumov/obsidian-lib/link', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mnaoumov/obsidian-lib/link')>()),
  generateMarkdownLink: vi.fn()
}));

// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import { MAX_REPORTED_ENTRIES_PER_SECTION } from '../consistency-check/report-entry-budget.ts';
// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import { translationsMap } from '../i18n/locales/translations-map.ts';
// eslint-disable-next-line import-x/first -- vi.mock must precede imports.
import {
  HtmlProblemCheckResult,
  HtmlProblemHandler
} from './html-problem-handler.ts';

const mockFindPluginApi = vi.mocked(findPluginApi);
const mockGetFileOrNull = vi.mocked(getFileOrNull);
const mockGenerateMarkdownLink = vi.mocked(generateMarkdownLink);

const existingPaths = new Set<string>();
const getFirstLinkpathDestination = vi.fn((linkpath: string, sourcePath: string): null | TFile => {
  const folder = sourcePath.includes('/') ? sourcePath.slice(0, sourcePath.lastIndexOf('/')) : '';
  const found = [linkpath, normalizeRelative(folder, linkpath)].find((candidate) => existingPaths.has(candidate))
    ?? [...existingPaths].find((path) => !linkpath.includes('/') && path.split('/').at(-1) === linkpath);
  return found ? castTo<TFile>({ path: found }) : null;
});
// eslint-disable-next-line unicorn/name-replacements -- Obsidian's own `MetadataCache` method name.
const app = castTo<App>({ metadataCache: { getFirstLinkpathDest: getFirstLinkpathDestination } });
const isPathIgnored = vi.fn((_path: string): boolean => false);
const pluginSettingsComponent = strictProxy<PluginSettingsComponent>({
  settings: castTo<PluginSettingsComponent['settings']>({ isPathIgnored })
});

function createApi(answers: Record<string, HtmlDiagnostic[] | null>, rangeAnswers: Record<string, HtmlRange[] | null> = {}): AdvancedMetadataCacheHtmlApi {
  return {
    getHtmlDiagnosticsSafe: vi.fn((path: string) => Promise.resolve(answers[path] ?? null)),
    getHtmlRangesSafe: vi.fn((path: string) => Promise.resolve(Object.hasOwn(rangeAnswers, path) ? rangeAnswers[path] ?? null : []))
  };
}

function createDiagnostic(kind: HtmlDiagnostic['kind'], html: string, line: number, offset: number): HtmlDiagnostic {
  return {
    kind,
    range: {
      html,
      isClosing: false,
      kind: 'tag',
      namespace: 'html',
      position: {
        end: { col: html.length, line, offset: offset + html.length },
        start: { col: 0, line, offset }
      },
      tagName: html.slice(1, -1).toLowerCase()
    }
  };
}

function createRange(html: string, line: number, offset: number, overrides: Partial<HtmlRange> = {}): HtmlRange {
  return {
    html,
    isClosing: html.startsWith('</'),
    kind: 'tag',
    namespace: 'html',
    position: {
      end: { col: html.length, line, offset: offset + html.length },
      start: { col: 0, line, offset }
    },
    tagName: /^<\/?(?<name>[a-z]+)/iu.exec(html)?.groups?.['name']?.toLowerCase() ?? null,
    ...overrides
  };
}

function normalizeRelative(folder: string, linkpath: string): string {
  const parts = folder === '' ? [] : folder.split('/');
  for (const part of linkpath.split('/')) {
    if (part === '..') {
      parts.pop();
    } else if (part !== '.') {
      parts.push(part);
    }
  }
  return parts.join('/');
}

describe('HtmlProblemHandler', () => {
  beforeAll(async () => {
    await initI18N(translationsMap);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    isPathIgnored.mockReturnValue(false);
    existingPaths.clear();
    mockGetFileOrNull.mockImplementation(({ pathOrFile }) => strictProxy<TFile>({ path: typeof pathOrFile === 'string' ? pathOrFile : pathOrFile?.path ?? '' }));
    mockGenerateMarkdownLink.mockImplementation(({ targetPathOrFile }) => `[[${typeof targetPathOrFile === 'string' ? targetPathOrFile : targetPathOrFile.path}]]`);
  });

  it('asks for contract 1.15.0 of Advanced Metadata Cache, once per walk', () => {
    const api = createApi({});
    mockFindPluginApi.mockReturnValue(api);
    const result = new HtmlProblemHandler({ app, pluginSettingsComponent }).createResult();
    expect(result.api).toBe(api);
    expect(mockFindPluginApi).toHaveBeenCalledExactlyOnceWith({ apiVersionRange: '^1.15.0', pluginId: 'advanced-metadata-cache' });
  });

  it('treats a revoked registry record as absent', () => {
    mockFindPluginApi.mockImplementation(() => {
      throw new Error('revoked');
    });
    expect(new HtmlProblemHandler({ app, pluginSettingsComponent }).createResult().api).toBeNull();
  });

  it('says the section was not checked when the provider is absent', async () => {
    mockFindPluginApi.mockReturnValue(null);
    const handler = new HtmlProblemHandler({ app, pluginSettingsComponent });
    const result = handler.createResult();
    await handler.check({ htmlProblems: result, notePath: 'note.md' });
    expect(result.toString(app, 'report.md')).toBe(
      '# HTML problems\nNot checked: needs the `Advanced Metadata Cache` plugin, version 2.5.0 or later, with its `HTML` module turned on.\n\n'
    );
  });

  it('reports each diagnostic in source order, with its line and kind', async () => {
    const api = createApi({
      'clean.md': [],
      'note.md': [
        createDiagnostic('sanitized', '<script>', 4, 50),
        createDiagnostic('unknown', '<nonExistingTag>', 1, 3),
        createDiagnostic('sanitized', '<nonExistingTag>', 1, 3)
      ]
    });
    mockFindPluginApi.mockReturnValue(api);
    const handler = new HtmlProblemHandler({ app, pluginSettingsComponent });
    const result = handler.createResult();
    await handler.check({ htmlProblems: result, notePath: 'note.md' });
    await handler.check({ htmlProblems: result, notePath: 'clean.md' });

    expect(result.toString(app, 'report.md')).toBe(
      '# HTML problems (3 in 1 notes)\n\n> [!warning]- [[note.md]] (3)\n'
        + '> - (line 2): `<nonExistingTag>` is changed or removed when Obsidian renders it\n'
        + '> - (line 2): `<nonExistingTag>` is not a known HTML element\n'
        + '> - (line 5): `<script>` is changed or removed when Obsidian renders it\n\n'
    );
  });

  it('keeps a backtick in the source from breaking the code span', async () => {
    mockFindPluginApi.mockReturnValue(createApi({ 'note.md': [createDiagnostic('unknown', '<x-a title="`">', 0, 0)] }));
    const handler = new HtmlProblemHandler({ app, pluginSettingsComponent });
    const result = handler.createResult();
    await handler.check({ htmlProblems: result, notePath: 'note.md' });
    expect(result.toString(app, 'report.md')).toContain('`<x-a title="\'">`');
  });

  it('keeps a multi-line snippet on one quoted line, so a # line in it never becomes a report section', async () => {
    mockFindPluginApi.mockReturnValue(createApi({ 'note.md': [createDiagnostic('unknown', '<x-scan>\n# aN N 9/1557/58\r\n  text</x-scan>', 0, 0)] }));
    const handler = new HtmlProblemHandler({ app, pluginSettingsComponent });
    const result = handler.createResult();
    await handler.check({ htmlProblems: result, notePath: 'note.md' });
    const text = result.toString(app, 'report.md');
    expect(text).toContain('> - (line 1): `<x-scan> # aN N 9/1557/58 text</x-scan>` is not a known HTML element\n');
    expect(text.match(/^#/gmu)).toHaveLength(1);
  });

  it('counts notes the provider could not answer for, and says so', async () => {
    mockFindPluginApi.mockReturnValue(createApi({ 'done.md': [] }));
    const handler = new HtmlProblemHandler({ app, pluginSettingsComponent });
    const result = handler.createResult();
    await handler.check({ htmlProblems: result, notePath: 'pending.md' });
    await handler.check({ htmlProblems: result, notePath: 'done.md' });
    expect(result.uncheckedNoteCount).toBe(1);
    const text = result.toString(app, 'report.md');
    expect(text).toContain('# HTML problems\nNo problems found\n\n');
    expect(text).toContain('Not checked: 1 note(s).');
  });

  it('skips an ignored note without asking the provider', async () => {
    const api = createApi({});
    mockFindPluginApi.mockReturnValue(api);
    isPathIgnored.mockReturnValue(true);
    const handler = new HtmlProblemHandler({ app, pluginSettingsComponent });
    const result = handler.createResult();
    await handler.check({ htmlProblems: result, notePath: 'note.md' });
    expect(api.getHtmlDiagnosticsSafe).not.toHaveBeenCalled();
    expect(result.uncheckedNoteCount).toBe(0);
  });

  it('leaves out a note deleted before the report is written', () => {
    const result = new HtmlProblemCheckResult(createApi({}));
    result.add('gone.md', [createDiagnostic('unknown', '<foo>', 0, 0)]);
    mockGetFileOrNull.mockReturnValue(null);
    expect(result.toString(app, 'report.md')).toBe('# HTML problems (1 in 1 notes)\n\n');
  });

  it('caps the listed entries like every other section', () => {
    const result = new HtmlProblemCheckResult(createApi({}));
    const diagnostics = Array.from({ length: MAX_REPORTED_ENTRIES_PER_SECTION + 1 }, (_, index) => createDiagnostic('unknown', '<foo>', index, index));
    result.add('a.md', diagnostics);
    result.add('b.md', [createDiagnostic('unknown', '<bar>', 0, 0)]);
    const text = result.toString(app, 'report.md');
    expect(text.match(/^> - /gmu)).toHaveLength(MAX_REPORTED_ENTRIES_PER_SECTION);
    expect(text).toContain('Not listed: 2 more.');
    expect(text).not.toContain('[[b.md]]');
  });

  describe('missing resource files', () => {
    async function runCheck(notePath: string, ranges: HtmlRange[]): Promise<HtmlProblemCheckResult> {
      mockFindPluginApi.mockReturnValue(createApi({ [notePath]: [] }, { [notePath]: ranges }));
      const handler = new HtmlProblemHandler({ app, pluginSettingsComponent });
      const result = handler.createResult();
      await handler.check({ htmlProblems: result, notePath });
      return result;
    }

    it('reports a note-relative, a vault-rooted and a percent-encoded src that resolve to nothing', async () => {
      const result = await runCheck('folder/note.md', [
        createRange('<img src="./missing.png">', 0, 0),
        createRange('<img src="!!files/gone/logo.png">', 1, 30),
        createRange('<video src="../%D0%BA%20x.mp4">', 2, 70)
      ]);
      expect(result.toString(app, 'report.md')).toBe(
        '# HTML problems (3 in 1 notes)\n\n> [!warning]- [[folder/note.md]] (3)\n'
          + '> - (line 1): `<img src="./missing.png">` points at a missing file: `./missing.png`\n'
          + '> - (line 2): `<img src="!!files/gone/logo.png">` points at a missing file: `!!files/gone/logo.png`\n'
          + '> - (line 3): `<video src="../%D0%BA%20x.mp4">` points at a missing file: `../к x.mp4`\n\n'
      );
    });

    it('reports a double-encoded src, which decodes only once, as the reading view does', async () => {
      existingPaths.add('к.png');
      const result = await runCheck('note.md', [createRange('<img src="%25D0%25BA.png">', 0, 0)]);
      expect(result.toString(app, 'report.md')).toContain('points at a missing file: `%D0%BA.png`');
    });

    it('stays silent for a src that resolves, relatively, from the root, by bare name or through an entity', async () => {
      existingPaths.add('folder/pic.png');
      existingPaths.add('assets/a&b.png');
      existingPaths.add('deep/folder/clip.mp3');
      const result = await runCheck('folder/note.md', [
        createRange('<img src="./pic.png">', 0, 0),
        createRange('<img src="assets/a&amp;b.png">', 1, 30),
        createRange('<audio src="clip.mp3">', 2, 60),
        createRange('<source src="folder/pic.png">', 3, 90)
      ]);
      expect(result.size).toBe(0);
    });

    it('never judges an external or data src, an iframe, a tag with no src, a closing tag or a block', async () => {
      const result = await runCheck('note.md', [
        createRange('<img src="https://example.com/x.png">', 0, 0),
        createRange('<img src="data:image/png;base64,AAAA">', 1, 40),
        createRange('<iframe src="missing.html">', 2, 80),
        createRange('<img alt="none">', 3, 110),
        createRange('<img src="">', 4, 130),
        createRange('</video>', 5, 150),
        createRange('<div><img src="block.png"></div>', 6, 160, { kind: 'block', tagName: null }),
        createRange('<image href="svg.png">', 7, 200, { namespace: 'svg' })
      ]);
      expect(result.size).toBe(0);
      expect(getFirstLinkpathDestination).not.toHaveBeenCalled();
    });

    it('keeps a provider diagnostic and a missing src on the same tag, in source order', async () => {
      const tag = '<img src="gone.png" onerror="x()">';
      mockFindPluginApi.mockReturnValue(createApi({ 'note.md': [{ kind: 'sanitized', range: createRange(tag, 0, 0) }] }, { 'note.md': [createRange(tag, 0, 0)] }));
      const handler = new HtmlProblemHandler({ app, pluginSettingsComponent });
      const result = handler.createResult();
      await handler.check({ htmlProblems: result, notePath: 'note.md' });
      expect(result.get('note.md')?.map((problem) => problem.kind)).toEqual(['missing', 'sanitized']);
    });

    it('keeps the diagnostics and counts the note unchecked when its ranges are not available', async () => {
      mockFindPluginApi.mockReturnValue(createApi({ 'note.md': [createDiagnostic('unknown', '<foo>', 0, 0)] }, { 'note.md': null }));
      const handler = new HtmlProblemHandler({ app, pluginSettingsComponent });
      const result = handler.createResult();
      await handler.check({ htmlProblems: result, notePath: 'note.md' });
      expect(result.get('note.md')).toHaveLength(1);
      expect(result.uncheckedNoteCount).toBe(1);
    });
  });
});
