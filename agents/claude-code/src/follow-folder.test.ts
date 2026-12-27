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

const told = (): readonly string[] => running.told.flatMap((news) => (news.kind === 'folder' ? [news.folder] : []));

/** A short turn, and the listing names this folder. */
async function worksIn(cwd: string): Promise<void> {
  running.answers(JSON.stringify([{ pid: running.pid, sessionId: 'one', status: 'idle', cwd }]));
  running.title('\u25D0 shop');
  running.title('\u2733 shop');
  await vi.advanceTimersByTimeAsync(1500);
}

it('is told when the person moves the agent to another one: the next start would go on in the old one, with the rules of another project', async () => {
  await worksIn('C:\\one');
  expect(told()).toStrictEqual([]);
  await worksIn('C:\\two');
  await worksIn('C:\\two');
  expect(told()).toStrictEqual(['C:\\two']);
});

it('is not told when the agent works in a copy of its own: it finds back there by itself, and the copy may be gone by then', async () => {
  await worksIn('C:\\one');
  await worksIn('C:\\one\\.claude\\worktrees\\try');
  expect(told()).toStrictEqual([]);
  await worksIn('C:\\two');
  expect(told()).toStrictEqual(['C:\\two']);
});
