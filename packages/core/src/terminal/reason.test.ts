import { describe, expect, it } from 'vitest';
import { type Reason, callsSince, needsThePerson, reasonShown } from './reason';
import type { TerminalState } from './state';

const reason = (kind: Reason['kind']): Reason => ({ kind, since: 5 });
const ALL: readonly TerminalState[] = [{ kind: 'starting' }, { kind: 'idle' }, { kind: 'background' }, { kind: 'working' }, { kind: 'waiting', about: null }, { kind: 'unclear' }, { kind: 'stopped', code: 0, why: null }];

describe('why somebody should come', () => {
  it('stands in the place of "free" and its like, and waits below whatever the agent says of itself. What it has said unasked waits for a command that still runs too', () => {
    const over = (one: Reason): readonly string[] => ALL.filter((state) => reasonShown({ state, reason: one }) !== null).map(({ kind }) => kind);
    expect([over(reason('asks')), over({ ...reason('unseen'), isUrgent: true }), over(reason('unseen'))]).toStrictEqual([['starting', 'idle', 'background'], ['starting', 'idle', 'background'], ['starting', 'idle']]);
    expect([reasonShown({ state: { kind: 'idle' } }), reasonShown({ state: { kind: 'idle' }, reason: null })]).toStrictEqual([null, null]);
  });

  it('counts when the agent waits, and when it has asked in plain words and that is to be seen', () => {
    const counted = (one: Reason | null): readonly string[] => ALL.filter((state) => needsThePerson({ state, reason: one })).map(({ kind }) => kind);
    expect(counted(reason('asks'))).toStrictEqual(['starting', 'idle', 'background', 'waiting']);
    expect([null, reason('unseen'), reason('cut-off'), reason('command-cut-off')].map(counted)).toStrictEqual([['waiting'], ['waiting'], ['waiting'], ['waiting']]);
  });

  it('is known by its time, whoever has said it', () => {
    const since = (state: TerminalState, one: Reason | null): number | null => callsSince({ state, since: 3, reason: one });
    expect([since({ kind: 'waiting', about: null }, reason('asks')), since({ kind: 'idle' }, reason('unseen')), since({ kind: 'working' }, reason('asks')), since({ kind: 'idle' }, null)]).toStrictEqual([3, 5, null, null]);
  });
});
