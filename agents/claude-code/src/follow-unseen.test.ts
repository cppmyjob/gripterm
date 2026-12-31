import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { followWith } from './follow';

const follow = followWith({ env: { CLAUDE_CONFIG_DIR: 'nowhere' }, folder: 'C:\\work\\shop', conversation: 'one', isNamed: false });

const REST = '\u2733 shop';
const WORK = '\u25D0 shop';
const listing = (entry: Readonly<Record<string, string>>): string => JSON.stringify([{ pid: 4242, sessionId: 'one', kind: 'interactive', ...entry }]);
const IDLE = listing({ status: 'idle' });
const ASKS = listing({ status: 'waiting', waitingFor: 'permission prompt' });

let running = new PretendRunning();
const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
const states = (): readonly string[] => running.told.flatMap((news) => (news.kind === 'state' ? [news.state.kind] : []));
/** It is free, and the listing goes on saying so. The mark stands at work for so long, and rests again. */
async function worksFor(ms: number, then = IDLE): Promise<void> {
  running.title(WORK);
  await pass(ms);
  running.answers(then);
  running.title(REST);
  await pass(1500);
}
beforeEach(async () => {
  vi.useFakeTimers();
  running = new PretendRunning();
  running.follow({ follow });
  running.answers(IDLE);
  running.title(REST);
  await pass(1500);
});
afterEach(() => { vi.useRealTimers(); });

it('a turn that is over before the listing tells of it is told all the same: the mark has stood at work. For a moment it does so without any work, and when the listing denies it all the time there was none', async () => {
  await worksFor(100);
  await worksFor(3000);
  expect(states()).toStrictEqual(['idle']);
  await worksFor(600);
  expect(states()).toStrictEqual(['idle', 'working', 'idle']);
});

it('one that has ended with a question about a permission is told too, and once', async () => {
  await worksFor(600, ASKS);
  running.typed();
  await pass(1500);
  expect(states()).toStrictEqual(['idle', 'working', 'waiting']);
});
