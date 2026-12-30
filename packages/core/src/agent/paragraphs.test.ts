import { expect, it } from 'vitest';
import { paragraphsOf } from './paragraphs';

it('rows that stand together are one paragraph, without the points of a list and the frames of a table', () => {
  expect(paragraphsOf([
    '',
    'The cart counts   the price',
    '  twice.   ',
    '',
    '',
    '  ┌───────┬───────┐',
    '  │ Place │ Price │',
    '  └───────┴───────┘',
    '',
    '  1. Do islands get it?',
    '  - Does a card count?',
    '────────────',
    'Shall I go on?',
    '',
  ])).toStrictEqual(['The cart counts the price twice.', 'Do islands get it? Does a card count?', 'Shall I go on?']);
});

it('the same signs in the middle of a row are words', () => {
  expect(paragraphsOf(['It takes a - b, 5. of them, and a \u2502 bar', '10)   the tenth', '\u2022 one - two']))
    .toStrictEqual(['It takes a - b, 5. of them, and a \u2502 bar the tenth one - two']);
});

it('nothing is no paragraph', () => {
  expect(paragraphsOf(['', '   '])).toStrictEqual([]);
});
