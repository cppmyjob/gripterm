import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { followWith } from './follow';

const listing = (status: string, waitingFor?: string): string => JSON.stringify([{ pid: 4242, sessionId: 'one', kind: 'interactive', status, waitingFor }]);
const [IDLE, BUSY, MENU] = [listing('idle'), listing('busy'), listing('waiting', 'dialog open')];
const [REST, WORK] = ['\u2733 shop', '\u25D0 shop'];

let running = new PretendRunning();
const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
const states = (): readonly string[] => running.told.flatMap((news) => (news.kind === 'state' ? [news.state.kind] : []));
/** The screen has moved and come to rest, and the program says this of itself then. */
async function shows(answer: string): Promise<void> {
  running.answers(answer);
  running.flow('moves');
  running.flow('quiet');
  await pass(40_000);
}

beforeEach(async () => {
  vi.useFakeTimers();
  running = new PretendRunning();
  running.follow({ follow: followWith({ env: { CLAUDE_CONFIG_DIR: 'nowhere' }, folder: 'C:\\work\\shop', conversation: 'one', isNamed: false }) });
  running.answers(IDLE);
  running.title(REST);
  await pass(40_000);
});
afterEach(() => { vi.useRealTimers(); });

it('a menu the person has opened at rest calls nobody, however long it stays open. One that opens by itself does, and so does one they open while the agent works', async () => {
  running.typed();
  await shows(MENU);
  await shows(MENU);
  expect(states()).toStrictEqual(['idle']);
  await shows(IDLE);
  await shows(MENU);
  running.title(WORK);
  await shows(BUSY);
  expect(states()).toStrictEqual(['idle', 'waiting', 'working']);
  // Nobody would see behind this one that the turn is over.
  running.typed();
  await shows(MENU);
  expect(states().slice(3)).toStrictEqual(['waiting']);
});
