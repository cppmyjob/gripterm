import type { BoardLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SHOP, cardWith } from '../testing/board';
import { wordsIn } from '../testing/files-page';
import { ALT, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await key('KeyA', ALT);
  program.forget();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

it('a card that has gone to a stage because the person has given its agent the command of it is said with a way back, once, and not when that is long ago', async () => {
  const told = (id: number, agoMs: number, over: object = {}): BoardLetter => ({ kind: 'board', lanes: [SHOP], cards: [cardWith(1, 'shop/code'), cardWith(2, 'shop/plan')], canUndo: true, step: { number: 1, at: { workflow: 'shop', stage: 'code' }, command: '/code', id, agoMs, ...over } });
  const hears = async (letter: BoardLetter): Promise<void> => { program.say(structuredClone(letter)); await page.whenStable(); };
  const note = (): string | null => { const one = root().querySelector('g-board .note'); return one === null ? null : wordsIn(one); };
  const WORDS = 'task 1 is at \u201CCode\u201D: you have told its agent /code Undo Alt+Z';
  await hears(told(7, 100));
  expect(note()).toBe(WORDS);
  await press('Undo');
  expect([note(), program.deeds]).toStrictEqual([null, [{ kind: 'undo' }]]);
  await hears(told(7, 200));
  expect(note()).toBeNull();
  await hears(told(8, 9000));
  expect(note()).toBe(WORDS);
  await vi.advanceTimersByTimeAsync(2000);
  await page.whenStable();
  expect(note()).toBeNull();
  await hears(told(9, 60_000, { at: { workflow: 'gone', stage: 'away' } }));
  expect(note()).toBeNull();
});
