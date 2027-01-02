import type { Said } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { claudeCode } from './claude-code';

const EDGE = '\u2500'.repeat(60);
const DOTS = '\u254C'.repeat(60);
const LINE = ['', EDGE, '\u276F\u00A0', EDGE, '  ? for shortcuts'];
const DONE = '\u273B Baked for 2s \u00B7 done 4:48 PM';

const said = (...rows: readonly string[]): Said | null => claudeCode.said({ rows, written: rows, cursor: null });
/** With the line where one writes below them. */
const above = (...rows: readonly string[]): Said | null => said(...rows, ...LINE);
const answer = (...paragraphs: readonly string[]): Said => ({ kind: 'answer', paragraphs, isWhole: true });

describe('a command that Claude Code does not know', () => {
  const unknown = (...rows: readonly string[]): readonly string[] | undefined => claudeCode.refuses?.({ rows, written: rows, cursor: null });

  it('is thrown away, and a row says so. Of several the last one stands at the end', () => {
    expect(unknown('\u2237 Unknown command: /review-the-code', '', '\u2237 Args from unknown skill: now', '', '\u276F hello', '', '\u25CF It is done.', '', '\u2237 Unknown command: /nm:other      ', ...LINE)).toStrictEqual(['/review-the-code', '/nm:other']);
    // Words of the agent about such a thing stand further in.
    expect(unknown('\u25CF The program says:', '', '  \u2237 Unknown command: /x', ...LINE)).toStrictEqual([]);
  });

  it('may have a name that is longer than a row', () => {
    expect(unknown('\u2237 Unknown command: /a-very-long-name-of', '  -a-command', '\u2237 Args from unknown skill: now', ...LINE)).toStrictEqual(['/a-very-long-name-of-a-command']);
    expect(unknown('\u2237 Unknown command: /a-very-long-name-of', '  -a-command')).toStrictEqual(['/a-very-long-name-of-a-command']);
  });
});

it('how the last words of the person begin stands at the left edge of the conversation, also while they wait for the end of a turn. The line, the list of commands and an answer are none of that', () => {
  const sent = (...rows: readonly string[]): string | null | undefined => claudeCode.sent?.({ rows, written: rows, cursor: null });
  const LIST = ['  \u276F /review-plan     Reads the plan', '    /review-code     Reads the code'];
  expect([sent('\u276F /review-code SHOP-1', '', '\u25CF It is done.', '', ...LIST, EDGE, '\u276F\u00A0/rev', EDGE), sent('\u276F go on', '', '\u276F /review-plan   ', '  \u23BF  Queued', ...LINE), sent('> /plan', ...LINE), sent('\u25CF Hello.', ...LINE), sent(EDGE, ' Which one?', '  \u276F 1. Yes')]).toStrictEqual(['/review-code SHOP-1', '/review-plan', '/plan', null, null]);
});

it('a command that it does not know is no answer, and no mishap of its service either: on a slow computer it looks for a moment as if it worked on that', () => {
  const SAID = ['\u25CF It is done.', '', '\u2237 Unknown command: /x'];
  expect([above(...SAID), above(...SAID, '', '\u2237 Args from unknown skill: again')]).toStrictEqual([{ kind: 'nothing' }, { kind: 'nothing' }]);
});

describe('the last answer of Claude Code', () => {
  it('stands behind the last point, and the time it took is no part of it', () => {
    expect(above('\u276F go on', '', '\u25CF It is done.', '', DONE, '', '\u276F and the cart', '', '\u25CF I have looked', '  at it.', '', '  Shall I move it?', '', DONE)).toStrictEqual(answer('I have looked at it.', 'Shall I move it?'));
  });

  it('stands behind another point on a Mac', () => {
    expect(above('\u23FA It is done.', '', DONE, '', '\u276F and the cart', '', '\u23FA I have looked.', '', '  Shall I move it?', '', '\u23FA Background command "Wait" completed', '', DONE)).toStrictEqual(answer('I have looked.', 'Shall I move it?'));
    expect(above('\u276F go on', '', '\u23FA Bash(npm run build)', '  \u23BF  done', '', DONE)).toStrictEqual({ kind: 'nothing' });
  });

  it('goes on to the line when nothing says how long it took, and what stands on the right belongs to the program', () => {
    expect(said('\u276F go on', '', '\u25CF It is done.', '', '', `${' '.repeat(40)}\u25D0 medium \u00B7 /effort`, ...LINE.slice(1))).toStrictEqual(answer('It is done.'));
  });

  it('is an old one when another agent has said something since, and none of its words belong to it', () => {
    const LOOKED = ['\u25CF I have looked.', '', '  Shall I move it?', '', DONE, '', '\u203A Message from @the-test: Is the cart red? (ctrl+o to expand)', ''];
    expect([above(...LOOKED), above(...LOOKED, '  Called gripterm', ''), above(...LOOKED, '\u203A Prompt from the gripterm plugin', '\u276F Gripterm, not the person: terminal t2 answered: passed', '')]).toStrictEqual([{ kind: 'nothing' }, { kind: 'nothing' }, { kind: 'nothing' }]);
    expect(above(...LOOKED, '  Called gripterm', '', '\u25CF I have told it.', '', DONE)).toStrictEqual(answer('I have told it.'));
  });

  it.each([
    ['is held back here', ['\u2237 Held peer message \u2014 from uds:x (peer claims name: review);', '  preview: \u00ABIs it red?\u00BB \u2014 not delivered to Claude (1 held).'], 'Held peer message rows are read now. Shall I go on?'],
    ['was let through', ['\u2237 Released 1 held cross-session message to Claude\'s queue (you approved it).'], 'Released 3 held orders. Shall I send the invoices too?'],
    ['is held back where it was sent to', ['\u2237 Cross-session message held by the receiving session (recipient:', '  uds:x). Claude in that session hasn\'t seen it.'], 'Cross-session message ids are kept. Shall I go on?'],
  ])('stands when the program says behind it that a message %s. That is no mishap of its service, and an answer may begin with the same words', (_what, rows, words) => {
    expect(above('\u276F go on', '', '\u25CF I have looked.', '', DONE, '', ...rows, '')).toStrictEqual(answer('I have looked.'));
    expect(above('\u276F go on', '', `\u25CF ${words}`, '', DONE)).toStrictEqual(answer(words));
  });

  it('is told without the words of a hook that hang on it', () => {
    expect(above('\u25CF I have looked.', '', '  Shall I move it?', '  \u23BF  Stop says: Remember the tests, will you?', '     And the letter?', '', DONE)).toStrictEqual(answer('I have looked.', 'Shall I move it?'));
  });

  it('may have every sign of the program among its words', () => {
    const words = ['\u25CF It writes \u25CF Task "x" and \u2237 and \u276F, then', '  a \u23BF Compacted and a \u258E bar, \u2500\u2500\u2500 a line and \u254C\u254C\u254C dots,', '  Jump to bottom (ctrl+end) \u2193 is what', '  it says there.'];
    expect(above(...words, '', '  That is all \u276F 1. of it.', '', DONE, '')).toStrictEqual(answer('It writes \u25CF Task "x" and \u2237 and \u276F, then a \u23BF Compacted and a \u258E bar, \u2500\u2500\u2500 a line and \u254C\u254C\u254C dots, Jump to bottom (ctrl+end) \u2193 is what it says there.', 'That is all \u276F 1. of it.'));
  });

  it('may end with a row of code that begins far to the right', () => {
    expect(said('\u25CF Like this:', '', `${' '.repeat(20)}}`, ...LINE.slice(1))).toStrictEqual(answer('Like this:', '}'));
  });

  it('has its quotations without their bar', () => {
    expect(above('\u25CF Ben says:', '', '  \u258E Is it free?', '', DONE)).toStrictEqual(answer('Ben says:', 'Is it free?'));
  });

  it.each([
    ['a recap', ['\u203B recap: You have asked for the cart. (turn off recaps in /config)']],
    ['a hook of the person that has failed', ['\u2237 Ran 1 stop hook ', '  \u23BF  Stop hook failed', '     Is the test green? No.']],
    ['the same as older versions draw it', ['\u25CF Ran 2 stop hooks (ctrl+o to expand)', '  \u23BF  Stop hook error']],
    ['a frame', ['\u256D\u2500\u2500\u2500\u2500\u2715', '\u2502 Resize your terminal to at least 110 columns \u2502', '\u2570\u2500\u2500\u2500\u2500']],
    ['a survey', ['\u25CF How is Claude doing this session? (optional)', '  1: Bad    2: Fine   3: Good   0: Dismiss']],
    ['the end of a command in the background', ['\u25CF Background command "Wait a while" completed (exit code 0)']],
  ])('is not %s below it', (_what, own) => {
    expect(above('\u25CF Shall I move it?', '', DONE, '', ...own)).toStrictEqual(answer('Shall I move it?'));
  });

  it('has lost its beginning when it is longer than the screen, also when the words of the person stay in the first row', () => {
    const rows = ['  the last lines', '', '  Which part do you want first?', '', DONE];
    const rest = { ...answer('the last lines', 'Which part do you want first?'), isWhole: false };
    expect([above(...rows), above('\u276F a long report please', ...rows)]).toStrictEqual([rest, rest]);
  });

  it('is read without the panel beside it, also where a sign is as wide as two', () => {
    const beside = (row: string, wide = 0): string => `${row.padEnd(40 - wide)}\u2502 is it free?`;
    expect(said(beside('\u276F go on'), beside(''), beside('\u25CF I have looked.'), beside('  \u2705 Shall I move it?', 1), beside(''), beside(DONE), ...LINE.map((row, place) => (place === 0 ? beside(row) : row)))).toStrictEqual(answer('I have looked. \u2705 Shall I move it?'));
  });

  it('a table in the first rows is no panel, however far down it goes', () => {
    const row = '  \u2502 Place \u2502 Price \u2502';
    expect(above(row, row, row, '', '  That is the table.', '', DONE)).toStrictEqual({ ...answer('That is the table.'), isWhole: false });
  });

  it('a table beside the panel stays in its place', () => {
    const beside = (row: string): string => `${row.padEnd(40)}\u2502 is it free?`;
    expect(said(...['  \u2502 Place \u2502 Price \u2502', '\u25CF Shall I move it?', '', '  \u2502 5? \u2502', '', DONE, ''].map(beside), ...LINE.slice(1))).toStrictEqual(answer('Shall I move it?'));
  });

  it.each<[string, readonly string[], object?]>([
    ['somebody has written more than one row, and nothing came back', ['\u25CF It is done.', '', '\u276F go on', '  with the cart?', '', DONE]],
    ['somebody has stopped it', ['\u25CF I have looked at half of it. Shall I', '', '\u2237 Interrupted \u00B7 What should Claude do instead?']],
    ['its service has refused', ['\u276F go on', '', '\u2237 API Error: 400 Why?'], { kind: 'refused', words: 'API Error: 400 Why?', below: '\u276F go on' }],
    ['it had nothing to say', ['\u25CF It is done.', '', DONE, '', '\u276F go on', '', DONE]],
    ['the last thing is what it has done', ['\u25CF Shall I build it?', '', '\u25CF Bash(npm run build)', '  \u23BF  Interrupted \u00B7 What should Claude do instead?']],
    ['the screen is empty', []],
  ])('is not there when %s', (_when, rows, more = {}) => {
    expect(above(...rows)).toStrictEqual({ kind: 'nothing', ...more });
  });

  it('is what the program says about it when its service has refused, however many models it has tried before. What stands above that tells it from the next one', () => {
    const refused = (...rows: readonly string[]): unknown => above('\u25CF It is half done.', '', '\u276F go on', '', '\u2237 Switched to Opus 5.5 because Opus 5.6 returned an error', '', ...rows, '', DONE);
    expect(refused('\u2237 API Error: the server is', '  overloaded', '', '  Try again later.')).toStrictEqual({ kind: 'refused', words: 'API Error: the server is overloaded', below: '\u25CF It is half done.\n\u276F go on\n\u2237 Switched to Opus 5.5 because Opus 5.6 returned an error' });
  });

  it('is read in a terminal it does not know too: there it draws another sign before the words of the person', () => {
    const plain = (...rows: readonly string[]): unknown => said(...rows.map((row) => row.replace('\u276F', '>')));
    expect(plain('\u276F go on', '', '\u25CF Shall I move it?', '', DONE, '', ...LINE)).toStrictEqual(answer('Shall I move it?'));
    expect(plain('\u25CF It is done.', '', '\u276F go on', '', ...LINE)).toStrictEqual({ kind: 'nothing' });
    expect(plain(EDGE, ' Bash command', '', DOTS, ' npm run build', DOTS, '', ' Do you want to proceed?', ' \u276F 1. Yes', '   2. No')).toStrictEqual({ kind: 'choice', words: 'npm run build' });
  });

  it('there was no turn when the conversation was made shorter by itself: the last answer is only drawn again', () => {
    const drawn = ['\u2237 Conversation compacted (ctrl+o to see the summary)', '  Earlier messages are saved in C:\\work', '', '\u25CF Shall I move it?', '', DONE];
    expect([above(...drawn), above(...drawn, '', '\u276F go on', '', '\u25CF It is done.', '', DONE)]).toStrictEqual([{ kind: 'shortened' }, answer('It is done.')]);
    expect(above(...drawn, '', '\u203A Message from @the-test: Is the cart red? (ctrl+o to expand)', '', '\u25CF It is. Shall I mend it?', '', DONE)).toStrictEqual(answer('It is. Shall I mend it?'));
  });

  it('there was no turn when the conversation was made shorter', () => {
    expect(above('\u25CF Shall I move it?', '', DONE, '', '\u276F /compact', '  \u23BF  Compacted (ctrl+o to see full summary)', '', '\u25CF Task "Wait a while" still running in background')).toStrictEqual({ kind: 'shortened' });
  });

  it.each([['\u2237 Compacted while idle'], ['  \u23BF  Compacted while idle (ctrl+o to see full summary)']])('there was no turn when the conversation was made shorter after an hour of rest: %s', (row) => {
    const rested = ['\u25CF Shall I move it?', '', DONE, '', row];
    expect([above(...rested), above(...rested, '', '\u25CF It is done.', '', DONE)]).toStrictEqual([{ kind: 'shortened' }, answer('It is done.')]);
  });

  it.each<[string, readonly string[], Said?]>([
    ['the screen is scrolled up', ['\u276F go on', '  Line 63 of a report.     Jump to bottom (ctrl+end) \u2193', ...LINE], { kind: 'scrolled' }],
    ['something new has come below', ['  Line 63 of a report.', `${' '.repeat(20)}1 new message (ctrl+end) \u2193`, ...LINE], { kind: 'scrolled' }],
    ['the whole conversation is shown', ['\u25CF Shall I move it?', '', EDGE, '  Showing detailed transcript \u00B7 ctrl+o to toggle']],
    ['a window of the program lies over it', ['\u25CF Shall I move it?', '', '\u2594'.repeat(60), '  /btw what is the price', '', '    It is five.', '', '  esc to close']],
    ['there are points with numbers in that window', ['\u25CF Shall I move it?', '', '\u2594'.repeat(60), '  /btw what is to be done', '', '    1. Move the price', '    2. Add a test', '', '  esc to close']],
  ])('nobody can see where it ends when %s', (_when, rows, told) => {
    expect(said(...rows)).toStrictEqual(told ?? null);
  });
});

describe('a question of Claude Code with answers to choose from', () => {
  const YES = ['   Do you want to proceed?', ' \u276F 1. Yes', '   2. No', '', ' esc to cancel'];

  it('a command is told by its own words, in one line', () => {
    expect(said('\u25CF Shall I build it?', '', EDGE, ' Bash command'.padEnd(120), ' Build the shop', '', DOTS, ' \u2502 cd shop &&', ' \u2502   npm run build', DOTS, '', ' \u2502 This command changes directory.', '', ...YES)).toStrictEqual({ kind: 'choice', words: 'npm run build' });
  });

  it.each([
    ['about a file', [EDGE, ' Edit file', ' cart.ts', '', DOTS, ' 1 -  is it free?', ' 1 +  it is', DOTS, '', ' Do you want to make this edit to cart.ts?', ' \u276F 1. Yes', '   2. No'], 'Do you want to make this edit to cart.ts?'],
    ['about a plan', ['\u2594'.repeat(60), '   Ready to code?', "   Here is Claude's plan:", '', `  ${DOTS}`, '   1. Who tells them?', `  ${DOTS}`, `  ${EDGE}`, '   Would you like to proceed?', '', '   \u276F 1. Yes, and use auto mode', '     2. Yes, manually approve edits'], 'Would you like to proceed?'],
    ['about what another agent has written', [EDGE, ' Held message from another session', '', ' Another Claude session sent a message: from uds:x (peer claims', ' name: review)', '', ' Message body (this is what will be delivered):', DOTS, ' Shall I stop?', ` ${'Look'.padEnd(80)}`, DOTS, ' Deliver by default: /config', ' \u276F Deny \u2014 drop it', '   Deliver this message to Claude'], 'Held message from another session'],
    ['about a command that is not shown', [EDGE, ' Bash command', '', ' Do you want to proceed?', ' \u276F 1. Yes'], 'Do you want to proceed?'],
    ['about more than one thing', [EDGE, '  Ask', '', '  Is it free?', '', '  Say which one.', '', '  \u276F 1. On the server'], 'Is it free?'],
    ['without a word', [EDGE, '', ' \u276F 1. Yes'], ''],
    ['with choices, over two rows, when another one is marked', [EDGE, '  Ask \u00B7 Price', '', '  Where shall the price of the delivery', '  be counted?', '    1. [ ] On the server', '         One place', '  \u276F 2. [\u2714] In the cart'], 'Where shall the price of the delivery be counted?'],
    ['that does not end with a sign', [EDGE, '  Ask \u00B7 Price', '', '  Say where the price is counted.', '  \u276F 1. On the server'], 'Say where the price is counted.'],
    ['before it starts', ['', EDGE, ' Trust this folder?', '', ' C:\\work\\shop', '', ' Files here can run code without asking.', '', ' \u276F No, exit', '   Yes, I trust this folder'], 'Trust this folder?'],
  ])('%s', (about, rows, words) => {
    // The agent wants to know something itself. Everything else its program asks, whether it may do that.
    const isOwn = /plan|more than one|choices|sign/u.test(about);
    expect(said('\u25CF There are two ways. Which one?', '', ...rows)).toStrictEqual({ kind: 'choice', words, ...(isOwn ? { isOwn } : {}) });
  });

  it('is read without the panel beside it, which goes down to the last row then', () => {
    const rows = ['\u25CF I write it.', '', EDGE, ' Create file', '', ' Do you want to create new.txt', ' in this folder?', ' \u276F 1. Yes', '   2. No'];
    expect(said(...rows.map((row) => `${row.padEnd(60)}\u2502 is it free?`))).toStrictEqual({ kind: 'choice', words: 'Do you want to create new.txt in this folder?' });
  });

  it('is not there when nothing stands above the answers, or no answers below the edge', () => {
    expect([said(' Shall I?', ' \u276F 1. Yes'), said(EDGE, ' Shall I?', ' 1.', ' that is all')]).toStrictEqual([null, null]);
  });
});
