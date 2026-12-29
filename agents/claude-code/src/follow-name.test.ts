import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { follow } from './follow';

let running = new PretendRunning();
beforeEach(() => {
  vi.useFakeTimers();
  running = new PretendRunning();
  running.follow({ follow });
});
afterEach(() => { vi.useRealTimers(); });

const told = (): readonly string[] => running.told.flatMap((news) => (news.kind === 'name' ? [news.name] : []));
const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };

/** What the listing says from now on. */
const isCalled = (name: string, sessionId = 'one', status = 'busy'): void => { running.answers(JSON.stringify([{ pid: running.pid, sessionId, status, name }])); };

/** It works, and is called as the terminal is. */
async function begin(): Promise<void> {
  isCalled('shop');
  running.title('\u25D0 shop');
  await pass(1500);
}

it('is told once when the person gives the conversation another name there, also in the middle of a turn, and the turning of the mark asks no more. The first one is that of the terminal', async () => {
  await begin();
  expect(told()).toStrictEqual([]);
  isCalled('delivery');
  running.title('\u25D1 delivery');
  await pass(500);
  const asked = running.questions.length;
  ['\u25D0 delivery', '\u25D1 delivery'].forEach((title) => { running.title(title); });
  await pass(3000);
  expect([told(), running.questions.length]).toStrictEqual([['delivery'], asked]);
});

it.each([0, 300])('is not told when it came with another conversation, %d ms after its number: the program has made that one up, and the terminal keeps its own', async (later) => {
  await begin();
  isCalled('shop', 'two');
  if (later > 0) running.title('\u25D1 shop (Branch)');
  await pass(later);
  isCalled('shop (Branch)', 'two');
  running.title('\u25D0 shop (Branch)');
  await pass(2000);
  expect(told()).toStrictEqual([]);
  isCalled('prices', 'two');
  running.title('\u25D1 prices');
  await pass(500);
  expect(told()).toStrictEqual(['prices']);
});
