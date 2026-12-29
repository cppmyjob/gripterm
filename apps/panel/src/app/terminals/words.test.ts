import type { TerminalState } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { howLong, when, wordsFor } from './words';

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
