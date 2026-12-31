import { type Address, keyOf } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StartQueue } from './start-queue';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const at = (number: number): Address => ({ machine: 'home', number });
function queueOf(count: number, isThere = (_number: number): boolean => true): { readonly queue: StartQueue; readonly started: number[] } {
  const started: number[] = [];
  const queue = new StartQueue(({ number }) => { if (isThere(number)) started.push(number); return isThere(number); });
  for (let number = 1; number <= count; number += 1) queue.push(at(number));
  return { queue, started };
}

it('two programs start at once, the next one when one of them has said something, or is silent for ten seconds', () => {
  const { queue, started } = queueOf(5);
  queue.next();
  expect(started).toStrictEqual([]);
  queue.open();
  expect(started).toStrictEqual([1, 2]);
  queue.started(keyOf(at(2)));
  expect(started).toStrictEqual([1, 2, 3]);
  // Twice is once.
  queue.started(keyOf(at(2)));
  vi.advanceTimersByTime(9_999);
  expect(started).toStrictEqual([1, 2, 3]);
  vi.advanceTimersByTime(1);
  expect(started).toStrictEqual([1, 2, 3, 4, 5]);
});

it('one that has gone meanwhile keeps nobody waiting', () => {
  const { queue, started } = queueOf(4, (number) => number > 2);
  queue.open();
  expect(started).toStrictEqual([3, 4]);
});

it('nobody is started any more when everything ends, and nothing is left running', () => {
  const { queue, started } = queueOf(3);
  queue.open();
  queue.stop();
  expect(vi.getTimerCount()).toBe(0);
  queue.next();
  expect(started).toStrictEqual([1, 2]);
});
