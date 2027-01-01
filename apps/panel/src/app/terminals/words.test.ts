import type { TerminalState } from '@gripterm/core';
import type { ReasonView } from '@gripterm/protocol';
import { describe, expect, it } from 'vitest';
import { howLong, inWords, toHear, when, wordsFor } from './words';

describe('how long', () => {
  it.each([
    [0, 'now'], [4999, 'now'], [5000, '5 s'], [59_999, '59 s'], [60_000, '1 min'], [3_599_999, '59 min'], [3_600_000, '1 h'], [86_399_999, '23 h'], [86_400_000, '1 d'], [864_000_000, '10 d'],
  ])('%s ms is "%s"', (ms, text) => {
    expect(howLong(ms)).toBe(text);
  });
});

it('what is a month old has a day instead', () => {
  const now = Date.parse('2026-03-01T12:00:00');
  expect([when(now - 86_400_000 * 29, now), when(now - 86_400_000 * 30, now)]).toStrictEqual(['29 d', '30 Jan 2026']);
});

describe('a state in words', () => {
  it.each<[TerminalState, string]>([
    [{ kind: 'starting' }, 'starting'],
    [{ kind: 'working' }, 'working'],
    [{ kind: 'waiting', about: null }, 'waits for you'],
    [{ kind: 'waiting', about: 'permission prompt' }, 'waits for you: permission prompt'],
    [{ kind: 'idle' }, 'free'],
    [{ kind: 'background' }, 'command still running'],
    [{ kind: 'unclear' }, 'unclear, have a look'],
    [{ kind: 'stopped', code: 0, why: null }, 'ended'],
    [{ kind: 'stopped', code: null, why: null }, 'ended'],
    [{ kind: 'stopped', code: 1, why: null }, 'ended with code 1'],
    [{ kind: 'stopped', code: null, why: 'There is no folder "x".' }, 'did not start'],
  ])('%o', (state, words) => {
    expect(wordsFor(state)).toBe(words);
  });
});

describe('what stands beside a name', () => {
  const [MINUTE, HOUR, IDLE] = [60_000, 3_600_000, { kind: 'idle' } as const];
  const NOW = Date.parse('2026-03-01T09:00:00');
  const why = (kind: ReasonView['kind'], forMs = MINUTE, isEarlier = false): ReasonView => ({ kind, forMs, isEarlier });
  const read = (reason: ReasonView | null, state: TerminalState = IDLE, now = NOW): string => { const { word, time } = inWords({ state, reason, forMs: 5 * HOUR }, { now, passed: MINUTE }); return `${word} · ${time}`; };

  it('is why the person should come and since when, or what the agent says of itself', () => {
    expect([null, why('asks'), why('unseen'), why('cut-off'), why('command-cut-off')].map((reason) => read(reason))).toStrictEqual(['free · 5 h', 'asks you · 2 min', 'not seen yet · 2 min', 'was cut off at work · 2 min', 'its command was cut off · 2 min']);
    expect([read(why('asks'), { kind: 'working' }), read(why('asks'), { kind: 'starting' })]).toStrictEqual(['working · 5 h', 'asks you · 2 min']);
  });

  it('is that it has finished when it was opened for some work and that is done', () => {
    const done = (state: TerminalState, reason: ReasonView | null = null): string => inWords({ state, reason, forMs: 0, canGo: true }, { now: NOW, passed: 0 }).word;
    expect([done(IDLE), done(IDLE, why('unseen')), done({ kind: 'stopped', code: 0, why: null })]).toStrictEqual(['finished', 'not seen yet', 'ended']);
  });

  it('is that it works as long as a command of it runs, also when nobody has seen yet what it has said unasked. A question comes before that, and an answer to the person', () => {
    const RUNS = { kind: 'background' } as const;
    expect([read(null, RUNS), read(why('unseen'), RUNS), read(why('asks'), RUNS), read({ ...why('unseen'), isUrgent: true }, RUNS)]).toStrictEqual(['working · 5 h', 'working · 5 h', 'asks you · 2 min', 'not seen yet · 2 min']);
  });

  it('what was asked before the program was started says on which day, by the calendar', () => {
    const asked = (hoursAgo: number, now = NOW): string => read(why('asks', hoursAgo * HOUR, true), IDLE, now);
    expect([asked(8), asked(10), asked(32), asked(34)]).toStrictEqual(['asked you earlier · 8 h', 'asked you yesterday · 10 h', 'asked you yesterday · 1 d', 'asked you earlier · 1 d']);
  });

  it('what it waits for is not said twice when that stands below', () => {
    const waits = { state: { kind: 'waiting', about: 'permission prompt' }, reason: null, forMs: 0 } as const;
    expect([false, true].map((isAskedBelow) => inWords(waits, { now: NOW, passed: 0 }, isAskedBelow).word)).toStrictEqual(['waits for you: permission prompt', 'waits for you']);
  });
});

describe('an agent that asks to go on', () => {
  it('is ready for the next stage, by the name of that', () => {
    const ready = { kind: 'ready', isEarlier: false, forMs: 0 } as const;
    expect([{ ...ready, stage: 'PR' }, ready].map((reason) => inWords({ state: { kind: 'idle' }, reason, forMs: 0 }, { now: 0, passed: 0 }).word)).toStrictEqual(['ready for PR', 'ready for the next stage']);
  });

  it('hears later that it may, and the list says so together with what others have to say to it', () => {
    const waits = { state: { kind: 'idle' }, forMs: 0, hears: 'after-its-turn', mayGo: true, mail: [], owed: [] } as const;
    expect([toHear(waits, 0), toHear({ ...waits, hears: 'after-your-word' }, 9000), toHear({ ...waits, state: { kind: 'stopped', code: 0, why: null }, mail: [{ from: 2, words: 'x' }], owed: [{ from: 3, answer: 'passed' }] }, 0), toHear({ ...waits, mayGo: false, hears: null }, 0)]).toStrictEqual([
      '\u201CAllow\u201D on its way', '\u201CAllow\u201D waits for your next word', '\u201CAllow\u201D, 1 answer, and 1 message wait until it goes on', null,
    ]);
  });
});
