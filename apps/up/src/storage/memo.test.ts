import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Memo } from './memo';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** A disk that can be told to refuse. */
function disk(): { readonly memo: Memo<string>; readonly said: readonly string[]; readonly on: string[]; readonly refuses: (is: boolean) => void } {
  const [said, on]: [string[], string[]] = [[], []];
  let isRefusing = false;
  const write = (thing: string): void => { if (isRefusing) throw new Error('EBUSY'); on.push(thing); };
  return { memo: new Memo('The list', { write }, (words) => { said.push(words); }), said, on, refuses: (is) => { isRefusing = is; } };
}
const seconds = (count: number): void => { vi.advanceTimersByTime(count * 1000); };

it('what could not be written is tried again by itself, and nobody hears of a disk that has refused for a moment', () => {
  const { memo, said, on, refuses } = disk();
  refuses(true);
  memo.write('one');
  memo.write('two');
  seconds(30);
  refuses(false);
  seconds(5);
  expect([on, said]).toStrictEqual([['two'], []]);
  seconds(300);
  expect(on).toStrictEqual(['two']);
  memo.end();
  expect(said).toStrictEqual([]);
});

it('whoever waits for that hears when it was written after all', () => {
  const caughtUp = vi.fn<() => void>();
  let isRefusing = true;
  const memo = new Memo<string>('The list', { write: () => { if (isRefusing) throw new Error('EBUSY'); } }, () => undefined, caughtUp);
  memo.write('one');
  expect(memo.isLate).toBe(true);
  seconds(5);
  isRefusing = false;
  expect(caughtUp).not.toHaveBeenCalled();
  seconds(5);
  expect([memo.isLate, caughtUp.mock.calls.length]).toStrictEqual([false, 1]);
  memo.write('two');
  expect(caughtUp).toHaveBeenCalledOnce();
});

it('after a minute the person hears why, and only once, also when something new comes in between', () => {
  const { memo, said, refuses } = disk();
  refuses(true);
  memo.write('one');
  seconds(59);
  expect(said).toStrictEqual([]);
  memo.write('two');
  seconds(6);
  seconds(600);
  memo.end();
  expect(said).toStrictEqual(['The list could not be written: Error: EBUSY']);
});

it('the next trouble has a minute of its own', () => {
  const { memo, said, refuses } = disk();
  for (const minutes of [2, 2]) {
    refuses(true);
    memo.write('one');
    seconds(60 * minutes);
    refuses(false);
    seconds(5);
  }
  expect(said).toHaveLength(2);
});

it('at the end nobody can try again, so it is said at once', () => {
  const { memo, said, on, refuses } = disk();
  refuses(true);
  memo.write('one');
  memo.end();
  refuses(false);
  seconds(60);
  expect([on, said]).toStrictEqual([[], ['The list could not be written: Error: EBUSY']]);
});
