import { describe, expect, it } from 'vitest';
import { codex } from './codex';

const FOOT = '  gpt-5 default';
/** As it was seen in the real program. What is between two waves is pale. */
const seen = (cursor: number | null, ...rows: readonly string[]): string | null => codex.line({ rows: rows.map((row) => row.replaceAll('~', '')), written: rows.map((row) => row.replaceAll(/~.*?~/gu, '')), cursor });

describe('the line where one writes to Codex', () => {
  it.each<[string, number, readonly string[], string]>([
    ['is empty, and shows a hint', 2, ['\u203A do it', '', '\u203A ~Explain this codebase~', '', FOOT], ''],
    ['has something in it', 1, ['', '\u203A half a phrase', '', FOOT], 'half a phrase'],
    ['has more than one row, with an empty one between them', 3, ['\u203A one', '  two', '', '  three', '  four', '', FOOT], 'one\n  two\n\n  three\n  four'],
    ['stands between two edges in a newer one', 1, ['\u2500'.repeat(30), '\u00BB ~Ask Codex to do anything~', '\u2500'.repeat(30), FOOT], ''],
    ['ends with the screen', 0, ['\u203A word'], 'word'],
  ])('%s', (_how, cursor, rows, line) => {
    expect(seen(cursor, ...rows)).toBe(line);
  });

  it('is not there when it asks something: then no cursor is seen', () => {
    expect(seen(null, '\u203A do it', '', '  Would you like to run the following command?', '', '\u203A 1. Yes, proceed (y)', '  2. No')).toBeNull();
  });

  it('keeps a command back that it does not know, and says so, also in a narrow terminal', () => {
    const keeps = (line: string, ...rows: readonly string[]): boolean | undefined => codex.unknown?.isKeptBack({ rows, written: rows, cursor: null }, line);
    const SAID = '\u2022 Unrecognized command \'/review-the-code\'. Type "/" for a list of supported commands.';
    expect([keeps('/review-the-code now', SAID, '', '\u203A /review-the-code now'), keeps('/review-the-code', '\u2022 Unrecognized command \'/review-the', '  -code\'. Type "/" for a list'), keeps('/review', SAID), keeps('/review-the-code', '\u203A /review-the-code')]).toStrictEqual([true, true, false, false]);
    expect(codex.unknown?.keys).toBe('\u0001 ');
  });

  it('is a plain text when a space stands before the command, and that is seen only when the program has drawn it', () => {
    const isText = (cursor: number | null, ...rows: readonly string[]): boolean | undefined => codex.unknown?.isText({ rows, written: rows, cursor });
    expect([isText(1, 'said', '\u203A  /review now', '', FOOT), isText(1, 'said', '\u203A /review now', '', FOOT), isText(1, 'said', '\u203A', '', FOOT), isText(null, 'said', '\u203A  /review now')]).toStrictEqual([true, false, false, false]);
  });

  it('is emptied sign by sign: the key that empties a line does nothing in some versions', () => {
    expect(codex.clears).toMatch(/^\u007F{100}$/u);
  });

  it('has the words above it that were sent the last, also as long as they wait for the end of a turn. The list of commands and what stands in the line are none of them', () => {
    const sent = (cursor: number | null, ...rows: readonly string[]): string | null | undefined => codex.sent?.({ rows, written: rows, cursor });
    const QUEUED = ['\u2022 Messages to be submitted after next tool call', '  \u21B3 $review-code SHOP-2', ''];
    expect([
      sent(4, '\u203A $review-plan  ', '', '\u2022 It is done.', '', '\u203A $rev', '', '  review-code  [Skill] Reads the code'), sent(6, '\u203A order it', '', '\u2022 Working', ...QUEUED, '\u203A', '', FOOT),
      sent(0, '\u203A Explain this codebase', '', FOOT), sent(null, '\u203A do it', '', '\u203A 1. Yes, proceed (y)'),
    ]).toStrictEqual(['$review-plan', '$review-code SHOP-2', null, null]);
  });

  it('is not there before the cursor has come to it', () => {
    expect(seen(0, '', '\u203A ~Explain this codebase~')).toBeNull();
  });
});
