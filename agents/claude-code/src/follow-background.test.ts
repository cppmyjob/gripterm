import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { followWith } from './follow';

/** There are no conversations. What they are called has tests of its own. */
const follow = followWith({ env: { CLAUDE_CONFIG_DIR: 'nowhere' }, folder: 'C:\\work\\shop', conversation: 'one', isNamed: false });

const REST = '\u2733 shop';
const WORK = '\u25D0 shop';
const listing = (status: string): string => JSON.stringify([{ pid: 4242, sessionId: 'one', kind: 'interactive', status }]);

let running = new PretendRunning();
const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
const states = (): readonly string[] => running.told.flatMap((news) => (news.kind === 'state' ? [news.state.kind] : []));

/** It was free, has worked, and its turn is over. Its listing goes on saying "busy". */
beforeEach(async () => {
  vi.useFakeTimers();
  running = new PretendRunning();
  running.follow({ follow });
  running.answers(listing('idle'));
  running.title(REST);
  await pass(1500);
  running.answers(listing('busy'));
  running.title(WORK);
  await pass(300);
  running.title(REST);
  await pass(1500);
});
afterEach(() => { vi.useRealTimers(); });

it('a command it has started still runs when its turn is over: neither at work nor free', async () => {
  expect(states()).toStrictEqual(['idle', 'working', 'background']);
  const asked = running.questions.length;
  // Until something happens there is no more to ask.
  await pass(10_000);
  expect(running.questions).toHaveLength(asked);
});

it('when that command has ended the agent goes on by itself', async () => {
  running.title(WORK);
  await pass(300);
  expect(states()).toStrictEqual(['idle', 'working', 'background', 'working']);
});

it('or it is free: nothing but its screen tells of that', async () => {
  running.answers(listing('idle'));
  running.flow('moves');
  await pass(30_000);
  expect(states()).toStrictEqual(['idle', 'working', 'background', 'idle']);
});
