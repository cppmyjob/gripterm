import type { Said } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { codex } from './codex';

const EDGE = '\u2500'.repeat(60);
const HINT = '\u203A ~Ask Codex to do anything~';
/** What is between two waves is pale. The cursor stands in the last line that has the sign, and nowhere when `cursor` is false. */
function said(rows: readonly string[], cursor = true): Said | null {
  const plain = rows.map((row) => row.replaceAll('~', ''));
  return codex.said({ rows: plain, written: rows.map((row) => row.replaceAll(/~.*?~/gu, '').trimEnd()), cursor: cursor ? plain.findLastIndex((row) => row.startsWith('\u203A')) : null });
}
const older = (...rows: readonly string[]): Said | null => said([...rows, '', '', HINT, '', '  gpt-5 default']);
const newer = (...rows: readonly string[]): Said | null => said([...rows, '', EDGE, HINT, EDGE, '  gpt-5 default']);
const answer = (...paragraphs: readonly string[]): Said => ({ kind: 'answer', paragraphs, isWhole: true });
const POINT = '~\u2022~ ';

describe.each([['0.129.0', older], ['0.180.0', newer]])('the last answer of Codex %s', (_version, above) => {
  it('stands behind the last pale point', () => {
    expect(above('\u203A go on', '', `${POINT}It is done.`, '', '\u203A and the cart', '', '\u2022 Ran npm test', '  \u2514 ok', '', `${POINT}I have looked`, '  at it.', '', '  Shall I move it?')).toStrictEqual(answer('I have looked at it.', 'Shall I move it?'));
  });

  it('may have every sign of the program among its words', () => {
    const words = ['It writes \u2022 Context compacted and \u25A0 and \u203A, then', '  a \u26A0 and \u2514 Tip: and a \u2502 bar, for $ 5', '  and 1. more.'];
    expect(above(`${POINT}${words.join('\n')}`.split('\n')[0] ?? '', ...words.slice(1), '', '  That is all \u203A of it.')).toStrictEqual(answer('It writes \u2022 Context compacted and \u25A0 and \u203A, then a \u26A0 and \u2514 Tip: and a \u2502 bar, for $ 5 and 1. more.', 'That is all \u203A of it.'));
  });

  it('is told without a tip that is the last of all', () => {
    expect(above(`${POINT}Shall I move it?`, '  ~\u2514~ Tip: Press alt+. to increase')).toStrictEqual(answer('Shall I move it?'));
  });

  it('is told without what the program writes below it', () => {
    expect(above(`${POINT}I have looked.`, '', '  Shall I move it?', '  ~\u2514~ Tip: Press alt+. to increase', '  the reasoning effort.', '', '  ~Worked for 2s \u2022 4:44 PM~', '', '\u26A0 Heads up: Long threads can be less accurate.')).toStrictEqual(answer('I have looked.', 'Shall I move it?'));
  });

  it('has lost its beginning when it is longer than the screen, also when the words of the person stay in the first row', () => {
    const rows = ['  the last lines', '', '  Which part do you want first?'];
    const rest = { ...answer('the last lines', 'Which part do you want first?'), isWhole: false };
    expect([above(...rows), above('\u203A a long report please', ...rows)]).toStrictEqual([rest, rest]);
  });

  it.each([
    ['somebody has stopped it', [`${POINT}I have looked at half of it. Shall I`, '', '\u25A0 Conversation interrupted - tell the model what to do. Something went wrong?']],
    ['the last thing is what it has done', [`${POINT}Shall I build it?`, '', '\u2022 Ran npm run build', '  \u2514 ok']],
    ['somebody has written more than one row, and nothing came back', [`${POINT}It is done.`, '', '\u203A go on', '  with the cart?']],
    ['the screen is empty', []],
    ['it had nothing to say', [`${POINT}Shall I build it?`, '', '\u203A go on', '', '  ~Worked for 2s \u2022 4:44 PM~']],
  ])('is not there when %s', (_when, rows) => {
    expect(above(...rows)).toStrictEqual({ kind: 'nothing' });
  });

  it('is what the program says about it when its service has refused, and what stands above that tells it from the next one', () => {
    expect(above('\u203A go on', '', '\u26A0 Model metadata not found.', '', '\u25A0 stream disconnected before completion: the server', '  is overloaded')).toStrictEqual({ kind: 'refused', words: 'stream disconnected before completion: the server is overloaded', below: '\u203A go on\n\u26A0 Model metadata not found.' });
    expect(above('\u25A0 {"error":{"message":"The model \\"x\\" is not there.","type":"invalid_request_error"}}')).toStrictEqual({ kind: 'refused', words: 'The model "x" is not there.', below: '' });
  });

  it('what the program says goes on at the left edge when it is longer than a row', () => {
    const limit = ["\u25A0 You've hit your usage limit. Upgrade to Pro, visit", 'https://chat.example/usage to purchase more credits', 'or try again at 7:30 AM.'];
    expect(above('\u203A go on', '', ...limit)).toStrictEqual({ kind: 'refused', words: "You've hit your usage limit. Upgrade to Pro, visit https://chat.example/usage to purchase more credits or try again at 7:30 AM.", below: '\u203A go on' });
    expect(above('\u203A go on', '', '\u25A0 {"error":{"message":"The model needs a newer program. Please', 'upgrade to the latest version.","type":"invalid_request_error"}}')).toStrictEqual({ kind: 'refused', words: 'The model needs a newer program. Please upgrade to the latest version.', below: '\u203A go on' });
    expect(above(`${POINT}Shall I move it?`, '', '\u26A0 Heads up: Long threads can be less accurate. Start a new', 'thread when that is possible.')).toStrictEqual(answer('Shall I move it?'));
  });

  it('there was no turn when the conversation was made shorter', () => {
    expect(above(`${POINT}Shall I move it?`, '', `${POINT}Context compacted \u00B7 0s`, '', '\u26A0 Heads up: Long threads can be less accurate.')).toStrictEqual({ kind: 'shortened' });
  });
});

describe('the screen of Codex', () => {
  it('nobody can see where the answer ends when something lies over it, and when somebody has scrolled up it is further down', () => {
    expect([newer('  Line 69 of a report.', '', `${' '.repeat(20)}\u2193 Back to bottom \u00B7 esc`), said([`${POINT}Shall I move it?`, '', '  >_ Session status', '', '  Model:   gpt-5', '', '  esc close'], false)]).toStrictEqual([{ kind: 'scrolled' }, null]);
    expect(said([`${POINT}This is what I would do:`, '', '  1. Move the price', '  2. Add a test', '', '  >_ Session status', '', '  Model:   gpt-5', '', '  esc close'], false)).toBeNull();
  });

  const YES = ['', '', '\u203A 1. Yes, proceed (y)', '  2. No (esc)', '', '  Press enter to confirm or esc to cancel'];
  it.each([
    ['a command is told by its own words, in one line', ['  Would you like to run the following command?', '', '  Environment: local', '', '  $ cd "C:/work/shop api" && git init made;', '   git add -A', ...YES], 'git init made; git add -A'],
    ['files', ['\u2022 Edited 2 files (+3 -1)', '  \u2514 cart.ts (+1 -1)', '    2 +  is it free?', '', '  Would you like to make the following edits?', '', '  Description: Apply proposed file edits', '  Destination: C:\\work\\cart.ts', ...YES], 'Would you like to make the following edits?'],
    ['choices', ['  Question 1/1 (1 unanswered)', '  Where shall the price', '  be counted?', '', '    1. On the server   One place for all', '  \u203A 2. In the cart     As it is now'], 'Where shall the price be counted?'],
    ['choices without a question', ['  Question 1/1 (1 unanswered)', '  Say where the price is counted.', '', '  \u203A 1. On the server   One place for all'], 'Say where the price is counted.'],
    ['a command that goes down to the answers', ['  Would you like to run the following command?', '', '  $ git init made', '\u203A 1. Yes, proceed (y)'], 'git init made'],
    ['nothing at all', ['', '\u203A 1. Yes, proceed (y)'], ''],
    ['the tenth of twelve choices, about 5 $ and "Question 1/2"', ['  Question 10/12 (3 unanswered)', '  Is Question 1/2 about 5 $ a day?', '', '  \u203A 1. Yes'], 'Is Question 1/2 about 5 $ a day?'],
    ['the end of the plan mode', [`${POINT}Proposed Plan`, '', '  1. Who tells them?', '', '', '  Implement this plan?', '', '\u203A 1. Yes, implement this plan', '  2. No, stay in Plan mode'], 'Implement this plan?'],
  ])('a question about %s', (about, rows, words) => {
    // The agent wants to know something itself. Everything else its program asks, whether it may do that.
    const isOwn = /choices|plan/u.test(about);
    expect(said(['\u203A go on', '', `${POINT}There are two ways. Which one?`, '', ...rows], false)).toStrictEqual({ kind: 'choice', words, ...(isOwn ? { isOwn } : {}) });
  });
});
