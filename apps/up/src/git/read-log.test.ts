import { expect, it } from 'vitest';
import { filesBy, readLines } from './read-log';

it('the files of somebody\'s commits, each at the time of the last one', () => {
  const printed = '\u00011700\0Ann\0\nsrc/a b.ts\0new.ts\0\u00011650\0Joann\0\nother.ts\0\u00011600\0Ann\0\nnew.ts\0old.ts\0\u00011500\0Ann\0';
  expect([...filesBy('Ann', printed)]).toStrictEqual([['src/a b.ts', 1_700_000], ['new.ts', 1_700_000], ['old.ts', 1_600_000]]);
  expect([...filesBy('Ann', '')]).toStrictEqual([]);
});

it('how many lines have come and gone, by the way of the file. A picture has no lines', () => {
  expect([...readLines('3\t1\tsrc/a b.ts\0-\t-\tlogo.png\0' + '5\t0\t\0' + '1\t1\told.ts\0new.ts\0' + '2\t0\tlast.ts\0')]).toStrictEqual([['src/a b.ts', { more: 3, fewer: 1 }], ['new.ts', { more: 5, fewer: 0 }], ['last.ts', { more: 2, fewer: 0 }]]);
});
