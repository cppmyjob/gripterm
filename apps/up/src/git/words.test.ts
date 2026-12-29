import { expect, it } from 'vitest';
import { inWords, lastWords } from './words';

it('what git has said can be read afterwards: without how far it was, without colours, and without a password', () => {
  const said = 'remote: Counting objects:  50% (1/2)\rremote: Counting objects: 100% (2/2), done.\nReceiving objects: 100% (2/2), 1.2 MiB | 3.00 MiB/s, done.\nResolving deltas: 100% (1/1), done.\n'
    + 'Total 3 (delta 1), reused 0 (delta 0), pack-reused 0\nremote: \u001B[31mDenied:\u001B[0m main is protected  \r\n\nfatal: unable to access \'https://ann:secret@example.com/shop.git/\': no\n';
  expect(inWords(said)).toBe('remote: Denied: main is protected\nfatal: unable to access \'https://example.com/shop.git/\': no');
  expect(inWords('')).toBe('');
  // One that has a sign in it that ends it.
  expect(inWords('from https://ann:p@ss@example.com/shop.git to ssh://git@example.com/shop@2')).toBe('from https://example.com/shop.git to ssh://example.com/shop@2');
  expect(inWords('unable to access \'https://ann:se/cret@example.com/shop.git/\'')).toBe('unable to access \'https://example.com/shop.git/\'');
  expect(inWords('nothing at https://example.com:8443/shop.git')).toBe('nothing at https://example.com:8443/shop.git');
});

it('of many lines the last ones are kept, and of a long one the beginning', () => {
  const lines = inWords(Array.from({ length: 40 }, (_, place) => `line ${place} ${'x'.repeat(500)}`).join('\n')).split('\n');
  expect([lines.length, lines[0]?.slice(0, 8), lines.at(-1)?.length]).toStrictEqual([12, 'line 28 ', 300]);
});

it.each([
  ['how far it is', 'Receiving objects:  45% (9/20)\rReceiving objects:  50% (10/20)\r', 'Receiving objects:  50% (10/20)'],
  ['the last one of several lines', 'From example.com:shop\n   1a2b..3c4d  main -> origin/main\n', '   1a2b..3c4d  main -> origin/main'],
  ['nothing', '\r\n', null],
])('at this moment it says %s', (_what, piece, words) => {
  expect(lastWords(piece)).toBe(words);
});
