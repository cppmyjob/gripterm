import { describe, expect, it } from 'vitest';
import { type Remark, findRemarks, remarksInWords } from './remarks';

const PLAN = ['# Coupons', '', 'The price comes from the browser.', 'The server writes it down.', '', '- later', '- later', '', 'The end.'];
/** About these lines of the plan as it is above. */
const about = (from: number, to: number, more: Partial<Remark> = {}): Remark => ({ id: from, from, to, lines: PLAN.slice(from - 1, to), quote: PLAN[from - 1] ?? '', skips: 0, words: 'Why?', ...more });
const inText = (...lines: readonly string[]): string => lines.join('\n');

describe('a remark about a place in a file', () => {
  it.each<[string, Remark, readonly string[], readonly [number, number] | null]>([
    ['stays where nothing has changed', about(3, 4), PLAN, [3, 4]],
    ['goes down when somebody writes above it', about(3, 4), ['New.', '', ...PLAN], [5, 6]],
    ['goes up when somebody takes something away there', about(3, 4), PLAN.slice(2), [1, 2]],
    ['is found when its lines are only moved in or out', about(3, 4), ['', '', '  The price  comes from the browser. ', '\tThe server writes it down.'], [3, 4]],
    ['belongs to the nearer one of two that are the same', about(7, 7), PLAN, [7, 7]],
    ['and to the nearer one when they have moved', about(6, 6), ['New.', ...PLAN], [7, 7]],
    ['has no place any more when somebody has changed one of its lines', about(3, 4), [...PLAN.slice(0, 3), 'The server asks again.'], null],
    ['and none at the end of a text that is shorter now', about(3, 4), PLAN.slice(0, 3), null],
  ])('%s', (_name, remark, lines, place) => {
    expect(findRemarks([remark], inText(...lines))).toStrictEqual([place === null ? null : { from: place[0], to: place[1] }]);
  });
});

describe('all remarks about a file', () => {
  it('are one message that an agent can go through, from the top, with the lines as they are now', () => {
    const later = about(6, 6, { quote: 'later', words: ' When?\nName the step. ' });
    const price = about(3, 4, { words: 'Take it from the server.' });
    expect(remarksInWords('docs/plan.md', [later, price], { text: inText('New.', ...PLAN), words: '' })).toBe(inText(
      'Notes on docs/plan.md, 2 places. Find each one and do what it says.', '',
      '1. Lines 4-5:', '> The price comes from the browser.', 'Take it from the server.', '',
      '2. Line 7:', '> later', 'When?', 'Name the step.',
    ));
  });

  it('come after what the person says about the whole of it. What was marked over several rows stays so, and a place that has changed is called that', () => {
    const rows = about(3, 4, { quote: '\tthe browser.\n\nThe server' });
    expect(remarksInWords('a.md', [rows], { text: 'Another text.', words: ' Look at this. ' })).toBe(inText(
      'Look at this.', '', 'Notes on a.md, 1 place. Find it and do what it says.', '',
      '1. This place has changed since. It was lines 3-4:', '>     the browser.', '>', '> The server', 'Why?',
    ));
  });
});
