import type { ProgramLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Troubles } from './told';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('what only the person can mend is said in the console, in the log and in the window. The first page hears what was said before there was one, and no second one hears it again', () => {
  const [said, logged, told]: [string[], string[], ProgramLetter[]] = [[], [], []];
  let pages = 0;
  const troubles = new Troubles({ say: (line) => { said.push(line); }, journal: { write: (line) => { logged.push(line); } }, tell: (letter) => { told.push(letter); }, isSomebodyThere: () => pages > 0 });
  troubles.tell('The list could not be read.');
  troubles.tell('Nor could the notes.');
  pages = 1;
  expect([told, troubles.unheard(), troubles.unheard()]).toStrictEqual([[], [{ kind: 'trouble', words: 'The list could not be read.\nNor could the notes.' }], []]);
  // The same is found out again and again.
  for (let times = 0; times < 2; times += 1) troubles.tell('The disk is full.');
  expect([told, troubles.unheard()]).toStrictEqual([[{ kind: 'trouble', words: 'The disk is full.' }], []]);
  expect([said, logged]).toStrictEqual(Array.from({ length: 2 }, () => ['The list could not be read.', 'Nor could the notes.', 'The disk is full.', 'The disk is full.']));
  vi.advanceTimersByTime(600_000);
  troubles.tell('The disk is full.');
  expect(told).toHaveLength(2);
});
