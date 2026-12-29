import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { followWith } from './follow';

/** There are no conversations. What they are called has tests of its own. */
const follow = followWith({ env: { CLAUDE_CONFIG_DIR: 'nowhere' }, folder: 'C:\\work\\shop', conversation: 'one', isNamed: false });

let running = new PretendRunning();
beforeEach(() => {
  vi.useFakeTimers();
  running = new PretendRunning();
  running.follow({ follow });
});
afterEach(() => { vi.useRealTimers(); });

const told = (): readonly string[] => running.told.flatMap((news) => (news.kind === 'folder' ? [news.folder] : []));

const listed = (cwd: string): string => JSON.stringify([{ pid: running.pid, sessionId: 'one', status: 'idle', cwd }]);

/** A short turn, and the listing names this folder. */
async function worksIn(cwd: string): Promise<void> {
  running.answers(listed(cwd));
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

it('is told when the copy is one of another project: that is where the person has moved the agent', async () => {
  await worksIn('C:\\one\\packages');
  await worksIn('C:\\One\\.claude\\worktrees\\try');
  expect(told()).toStrictEqual([]);
  await worksIn('C:\\two\\.claude\\worktrees\\fix');
  expect(told()).toStrictEqual(['C:\\two\\.claude\\worktrees\\fix']);
});

it('is noticed as soon as the screen rests after the person has typed: the title says nothing about it, and the window may be closed next', async () => {
  await worksIn('C:\\one');
  running.answers(listed('C:\\two'));
  running.typed();
  running.flow('moves');
  await vi.advanceTimersByTimeAsync(700);
  running.flow('quiet');
  await vi.advanceTimersByTimeAsync(10);
  expect(told()).toStrictEqual(['C:\\two']);
  const asked = running.questions.length;
  running.flow('moves');
  running.flow('quiet');
  await vi.advanceTimersByTimeAsync(10);
  expect(running.questions).toHaveLength(asked);
});
