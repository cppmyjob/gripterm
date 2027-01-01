import type { Seen } from '@gripterm/core';
import { expect, it } from 'vitest';
import { Refusals } from './refusals';

/** A screen on which the program of the agent says that it does not know these. */
const shows = (...commands: readonly string[]): Seen => ({ rows: commands, written: commands, cursor: null });
const watch = (): Refusals => new Refusals(({ rows }) => rows);

it('a command that was sent is refused as soon as the screen says so, and that is told once with all its words', () => {
  const refusals = watch();
  expect(refusals.isDue).toBe(false);
  refusals.sends('/review SHOP-1', shows());
  expect([refusals.isDue, refusals.in(shows()), refusals.in(shows('/other')), refusals.in(shows('/review')), refusals.in(shows('/review')), refusals.isDue]).toStrictEqual([true, null, null, '/review SHOP-1', null, false]);
});

it('the same command may have been refused before, and stand there still', () => {
  const refusals = watch();
  refusals.sends('  /review', shows('/review', '/other', '/review'));
  expect([refusals.in(shows('/review', '/other', '/review')), refusals.in(shows('/review', '/other', '/review', '/review'))]).toStrictEqual([null, '  /review']);
});

it('nothing is refused any more when the agent has begun to work, and nothing that is no command, or where no program says so', () => {
  const [works, words, silent] = [watch(), watch(), new Refusals(undefined)];
  works.sends('/review', shows());
  works.forget();
  words.sends('look at /review', shows());
  silent.sends('/review', shows());
  expect([works, words, silent].map((one) => [one.isDue, one.in(shows('/review'))])).toStrictEqual([[false, null], [false, null], [false, null]]);
  // A word that comes after a command takes its place.
  const both = watch();
  both.sends('/review', shows());
  both.sends('thank you', shows());
  expect(both.in(shows('/review'))).toBeNull();
});
