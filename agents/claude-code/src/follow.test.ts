import { PretendRunning } from '@gripterm/testkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { follow } from './follow';

const REST = '\u2733 shop';
const WORK = '\u25D0 shop';
const WORK_TOO = '\u25D1 shop';

interface Entry { readonly status?: string; readonly waitingFor?: string; readonly sessionId?: string; readonly pid?: number }
const listing = (...entries: readonly Entry[]): string => JSON.stringify(entries.map((entry) => ({ pid: 4242, sessionId: 'one', kind: 'interactive', ...entry })));
const BUSY = listing({ status: 'busy' });
const IDLE = listing({ status: 'idle' });
const ASKS = listing({ status: 'waiting', waitingFor: 'permission prompt' });

let running = new PretendRunning();
let stop = (): void => undefined;
beforeEach(() => {
  vi.useFakeTimers();
  running = new PretendRunning();
  stop = running.follow({ follow });
});
afterEach(() => { vi.useRealTimers(); });

const slowly = async (): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, 300); }); };
const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
const states = (): readonly string[] => running.told.flatMap((news) => (news.kind === 'state' ? [news.state.kind] : []));

/** Past the start: it has shown its mark and said that it is free. */
async function settle(answer = IDLE): Promise<void> {
  running.answers(answer);
  running.title(REST);
  await pass(1500);
}

describe('what it asks, and how', () => {
  it('asks its own program, with the background view it switched off for the terminal switched on again', async () => {
    await settle();
    expect(running.questions[0]).toStrictEqual({ args: ['agents', '--json'], change: { CLAUDE_CODE_DISABLE_AGENT_VIEW: null } });
  });

  it('a title without a mark is no reason to ask', async () => {
    running.answers(IDLE);
    ['claude', 'shop', ''].forEach((title) => { running.title(title); });
    await pass(5000);
    expect(running.questions).toHaveLength(0);
  });

  it('the turning of the mark is no reason either', async () => {
    await settle();
    running.answers(BUSY);
    running.title(WORK);
    await pass(100);
    const asked = running.questions.length;
    [WORK_TOO, WORK, WORK_TOO].forEach((title) => { running.title(title); });
    await pass(3000);
    expect(running.questions).toHaveLength(asked);
  });
});

describe('a turn from beginning to end', () => {
  it('free, at work, asks, at work, free', async () => {
    await settle();
    running.answers(BUSY);
    running.title(WORK);
    await pass(10);
    running.answers(ASKS);
    running.title(REST);
    await pass(10);
    expect(running.state).toStrictEqual({ kind: 'waiting', about: 'permission prompt' });
    running.answers(BUSY);
    running.title(WORK);
    await pass(10);
    running.answers(IDLE);
    running.title(REST);
    await pass(10);
    expect(states()).toStrictEqual(['idle', 'working', 'waiting', 'working', 'idle']);
  });

  it('a refusal does not move the mark, so what the person typed is the reason to ask', async () => {
    await settle(ASKS);
    running.answers(IDLE);
    running.typed();
    await pass(400);
    expect(states()).toStrictEqual(['waiting', 'idle']);
  });

  it('a refusal is seen also when the listing is slow to say so, and still within a second', async () => {
    await settle(ASKS);
    running.typed();
    await pass(500);
    running.answers(IDLE);
    await pass(250);
    expect(states()).toStrictEqual(['waiting', 'idle']);
  });

  it('typing to one who does not wait is no reason to ask', async () => {
    await settle();
    const asked = running.questions.length;
    running.typed();
    await pass(1000);
    expect(running.questions).toHaveLength(asked);
  });

  it('many keys are hardly more than one', async () => {
    await settle(ASKS);
    const asked = running.questions.length;
    for (let key = 0; key < 50; key += 1) running.typed();
    await pass(10_000);
    expect(running.questions.length - asked).toBeLessThanOrEqual(3);
  });
});

describe('the listing is a little behind the mark', () => {
  it('is asked again until it agrees, and what it said before is not told', async () => {
    await settle();
    running.title(WORK);
    await pass(300);
    running.answers(BUSY);
    await pass(300);
    expect(states()).toStrictEqual(['idle', 'working']);
  });

  it('goes on saying "busy" for a command that was left in the background: the title is right then, the agent is free', async () => {
    await settle();
    running.answers(BUSY);
    running.title(WORK);
    await pass(300);
    running.title(REST);
    await pass(1500);
    expect(states()).toStrictEqual(['idle', 'working', 'idle']);
    const asked = running.questions.length;
    // Until something happens there is no more to ask.
    await pass(10_000);
    expect(running.questions).toHaveLength(asked);
  });

  it('says "busy" and the title has never been seen at work: a newer program may have another sign for it, so the listing is believed', async () => {
    await settle(BUSY);
    expect(states()).toStrictEqual(['working']);
  });

  it('has a record before it has a state', async () => {
    running.answers(listing({}));
    running.title(REST);
    await pass(300);
    expect(states()).toStrictEqual([]);
    running.answers(IDLE);
    await pass(300);
    expect(states()).toStrictEqual(['idle']);
  });
});

describe('the first words', () => {
  it('a question at the start is told at once: the program offers something and waits', async () => {
    running.answers(listing({ status: 'waiting', waitingFor: 'dialog open' }));
    running.title(REST);
    await pass(10);
    expect(running.state).toStrictEqual({ kind: 'waiting', about: 'dialog open' });
  });

  it('nobody in the listing and no mark: it says nothing, and somebody else decides what that means', async () => {
    running.answers('[]');
    running.flow('quiet');
    await pass(10_000);
    expect(running.told).toStrictEqual([]);
  });

  it('a record without a state and no mark is no word either: it asks something before it goes on with a long conversation', async () => {
    running.answers(listing({}));
    running.flow('moves');
    await pass(10_000);
    expect(states()).toStrictEqual([]);
    running.answers(IDLE);
    running.title(REST);
    await pass(10);
    expect(states()).toStrictEqual(['idle']);
  });

  it('the mark is there a moment before the listing', async () => {
    running.answers('[]');
    running.title(REST);
    await pass(500);
    running.answers(IDLE);
    await pass(1000);
    expect(states()).toStrictEqual(['idle']);
  });

  it('is unclear when it has begun and never gets into the listing', async () => {
    running.answers('[]');
    running.title(REST);
    await pass(3000);
    expect(states()).toStrictEqual([]);
    await pass(4000);
    expect(states()).toStrictEqual(['unclear']);
  });
});

it('a program that starts itself anew has another number then, and is known by its conversation and by nothing less', async () => {
  await settle();
  running.answers(listing({ status: 'waiting', pid: 5000, sessionId: 'of somebody else' }));
  running.title(WORK);
  await pass(300);
  // For a moment its record may have no number. A stranger without one is still a stranger.
  running.answers(JSON.stringify([{ sessionId: 'one', status: 'busy' }]));
  await pass(1000);
  running.answers(JSON.stringify([{ sessionId: 'of somebody else', status: 'waiting' }, { pid: 5000, sessionId: 'one', status: 'busy' }]));
  running.flow('moves');
  await pass(31_000);
  expect(states()).toStrictEqual(['idle', 'working']);
  // From then on by its new number: the conversation may become another one too.
  running.answers(listing({ status: 'idle', pid: 5000, sessionId: 'two' }));
  running.title(REST);
  await pass(3000);
  expect(states()).toStrictEqual(['idle', 'working', 'idle']);
  expect(running.told.at(-1)).toStrictEqual({ kind: 'state', state: { kind: 'idle' } });
});

describe('the conversation', () => {
  it('is told once, and again when it becomes another one', async () => {
    await settle();
    running.answers(listing({ status: 'idle', sessionId: 'two' }));
    running.title(WORK);
    running.title(REST);
    await pass(2000);
    expect(running.told.filter((news) => news.kind === 'conversation')).toStrictEqual([{ kind: 'conversation', id: 'one' }, { kind: 'conversation', id: 'two' }]);
  });
});

describe('a screen that moves', () => {
  it('is hardly a reason to ask while the mark is there: a status line may move it every two seconds', async () => {
    await settle();
    const asked = running.questions.length;
    for (let second = 0; second < 60; second += 1) {
      running.flow(second % 2 === 0 ? 'moves' : 'quiet');
      await pass(1000);
    }
    expect(running.questions.length - asked).toBeLessThanOrEqual(2);
    expect(running.questions.length - asked).toBeGreaterThan(0);
  });

  it('is the only reason to ask when the person has switched the mark off', async () => {
    running.answers(IDLE);
    running.flow('moves');
    await pass(100);
    expect(states()).toStrictEqual(['idle']);
    running.answers(BUSY);
    running.flow('moves');
    await pass(2100);
    expect(states()).toStrictEqual(['idle', 'working']);
  });
});

describe('when it cannot be asked', () => {
  it('says so at once at the start, and goes on trying', async () => {
    running.title(REST);
    await pass(10);
    expect(states()).toStrictEqual(['unclear']);
    running.answers(IDLE);
    await pass(6000);
    expect(states()).toStrictEqual(['unclear', 'idle']);
  });

  it.each([['nothing', null], ['not a listing', 'command not found'], ['something else', '{"error":1}']])('believes three failures later on: %s', async (_what, broken) => {
    await settle();
    running.answers(broken);
    running.title(WORK);
    await pass(600);
    expect(states()).toStrictEqual(['idle']);
    await pass(1000);
    expect(states()).toStrictEqual(['idle', 'unclear']);
  });

  it('a word of a newer program is unclear, not a guess', async () => {
    await settle(listing({ status: 'dreaming' }));
    expect(states()).toStrictEqual(['unclear']);
  });

  it('one failure between two answers is nothing', async () => {
    await settle();
    running.answers(null);
    running.title(WORK);
    await pass(10);
    running.answers(BUSY);
    await pass(1000);
    expect(states()).toStrictEqual(['idle', 'working']);
  });

  it('is unclear when it was in the listing and is not any more', async () => {
    await settle();
    running.answers('[]');
    running.title(WORK);
    await pass(10);
    expect(states()).toStrictEqual(['idle']);
    await pass(1500);
    expect(states()).toStrictEqual(['idle', 'unclear']);
  });
});

it('asks nothing any more after it was told to stop, not even what it had planned', async () => {
  running.title(REST);
  await pass(10);
  expect(states()).toStrictEqual(['unclear']);
  stop();
  const asked = running.questions.length;
  running.title(WORK);
  running.flow('moves');
  await pass(60_000);
  expect(running.questions).toHaveLength(asked);
});

it('an answer that comes after the stop is not told', async () => {
  running.thinks(slowly);
  running.answers(IDLE);
  running.title(REST);
  await pass(100);
  stop();
  await pass(1000);
  expect(running.told).toStrictEqual([]);
});

it('asks one question at a time, and one more for everything that happened meanwhile', async () => {
  await settle();
  const asked = running.questions.length;
  running.thinks(slowly);
  running.answers(BUSY);
  running.title(WORK);
  running.title(REST);
  running.title(WORK);
  await pass(299);
  expect(running.questions).toHaveLength(asked + 1);
  await pass(2000);
  expect(running.questions).toHaveLength(asked + 2);
  expect(running.state).toStrictEqual({ kind: 'working' });
});
