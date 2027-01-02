import { describe, expect, it } from 'vitest';
import { claudeCode } from './claude-code';

const EDGE = '\u2500'.repeat(40);
const NAMED_EDGE = `${'\u2500'.repeat(28)} delivery \u2500\u2500`;
const FOOT = '  \u23F5\u23F5 accept edits on (shift+tab to cycle)';
/** As it was seen in the real program. What is between two waves is pale. */
const seen = (...rows: readonly string[]): string | null => claudeCode.line({ rows: rows.map((row) => row.replaceAll('~', '')), written: rows.map((row) => row.replaceAll(/~.*?~/gu, '')), cursor: null });

describe('the line where one writes to Claude Code', () => {
  it.each([
    ['is empty', ['\u273B Worked for 2s', NAMED_EDGE, '\u276F\u00A0', EDGE, FOOT], ''],
    ['shows a hint, and nobody has written that', [EDGE, '\u276F\u00A0~Try "fix lint errors"~', EDGE, FOOT], ''],
    ['has something in it', [EDGE, '\u276F\u00A0half a phrase', EDGE, FOOT], 'half a phrase'],
    ['has more than one row', [EDGE, '\u276F\u00A0one and', '  two', EDGE, FOOT], 'one and\n  two'],
    ['has the sign that is drawn in a terminal it does not know', ['> begin', '', EDGE, '>\u00A0half a phrase', EDGE, FOOT], 'half a phrase'],
    ['stands below what was said before', ['\u276F begin', '', EDGE, '\u276F\u00A0', EDGE, FOOT], ''],
  ])('%s', (_how, rows, line) => {
    expect(seen(...rows)).toBe(line);
  });

  it.each([
    ['it asks whether it may do something', ['\u276F begin', '', EDGE, ' Create file', ' Do you want to create file-1.txt?', ' \u276F 1. Yes', '   2. No', '', ' esc to cancel']],
    ['its plan is ready', [EDGE, '   Would you like to proceed?', '', '   \u276F 1. Yes, and use auto mode', '     2. Yes, manually approve edits']],
    ['it is only starting', ['\u276F']],
    ['a long list hides its lower edge', [EDGE, '\u276F /mo', '  /model']],
  ])('is not there when %s', (_when, rows) => {
    expect(seen(...rows)).toBeNull();
  });

  it('shows of a long text only how many rows come after its first one. It is all there when that are as many', () => {
    const PAGE = Array.from({ length: 18 }, (_row, place) => `row ${place}`).join('\n');
    const holds = (line: string): boolean | undefined => claudeCode.holds?.(line, PAGE);
    expect(['[Pasted text #1 +17 lines]', '[Pasted text #12 +17 lines]', '[Pasted text #1 +16 lines]', '[Pasted text #1 +17 lines] and more', 'row 0'].map(holds)).toStrictEqual([true, true, false, false, false]);
  });
});
