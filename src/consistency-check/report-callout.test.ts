import {
  describe,
  expect,
  it
} from 'vitest';

import {
  countFindings,
  formatReportCallout,
  formatReportHeading
} from './report-callout.ts';

describe('formatReportCallout', () => {
  it('quotes each line into a collapsed callout and ends with a blank line', () => {
    expect(formatReportCallout('[[a.md]]', 2, ['- one', '- two'])).toBe('> [!warning]- [[a.md]] (2)\n> - one\n> - two\n\n');
  });

  it('quotes every physical line of a line that spans several, so nothing leaves the callout', () => {
    expect(formatReportCallout('[[a.md]]', 1, ['- <div>\n# heading\r\n</div>'])).toBe('> [!warning]- [[a.md]] (1)\n> - <div>\n> # heading\n> </div>\n\n');
  });
});

describe('formatReportHeading', () => {
  it('carries the totals', () => {
    expect(formatReportHeading('Bad links', 412, 37)).toBe('# Bad links (412 in 37 notes)\n');
    expect(formatReportHeading('Path compatibility', 3, 2, 'items')).toBe('# Path compatibility (3 in 2 items)\n');
  });
});

describe('countFindings', () => {
  it('sums every group', () => {
    expect(countFindings([[1, 2], [], [3]])).toBe(3);
  });
});
