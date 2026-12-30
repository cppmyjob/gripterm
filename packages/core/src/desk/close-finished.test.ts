import { describe, expect, it } from 'vitest';
import type { Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { finishedIn } from './finished';
import { type Outcome, obey } from './obey';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const DONE = { isDone: true, group: 1 } as const;
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, ...over });
const byAgent = (number: number): Pick<Terminal, 'origin'> => ({ origin: { by: 'agent', number, name: `task ${number}` } });
const BY_PERSON: Pick<Terminal, 'origin'> = { origin: { by: 'person' } };
const desk = (...terminals: readonly Terminal[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals });
const command = (before: Desk, deed: Deed): Outcome => obey(before, { by: { kind: 'person', at: 'here' }, deed }, { now: 5000, agents: [] });
const done = (outcome: Outcome): Extract<Outcome, { kind: 'done' }> => { if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome; };
const numbers = (all: readonly Terminal[]): readonly number[] => all.map(({ address }) => address.number);

describe('those who have finished in a group', () => {
  it('are the ones opened below another one, by an agent or the person, and never one that was opened by itself', () => {
    const all = [terminal(1, DONE), terminal(2, { ...DONE, ...byAgent(1) }), terminal(3, { ...DONE, ...BY_PERSON }), terminal(4, { ...DONE, ...BY_PERSON, isDone: false }), terminal(5, { isDone: true })];
    expect([numbers(finishedIn(all, terminal(4, DONE))), numbers(finishedIn(all, terminal(5))), numbers(finishedIn(all.slice(1), terminal(2, DONE)))]).toStrictEqual([[2, 3], [], [2, 3]]);
  });

  it('are not finished as long as one is not that they have opened themselves', () => {
    const all = (isDone: boolean): readonly Terminal[] => [terminal(1, { group: 1 }), terminal(2, { ...DONE, ...byAgent(1) }), terminal(3, { ...DONE, ...byAgent(2) }), terminal(4, { ...DONE, ...byAgent(3), isDone })];
    expect([numbers(finishedIn(all(false), terminal(1, DONE))), numbers(finishedIn(all(true), terminal(1, DONE)))]).toStrictEqual([[], [2, 3, 4]]);
  });
});

it('one that has not given the answer somebody waits for has not finished what it was opened for', () => {
  const opened = (expects: readonly string[] | null): readonly number[] => numbers(finishedIn([terminal(1, { group: 1 }), terminal(2, { ...DONE, ...byAgent(1), expects })], terminal(1, DONE)));
  expect([opened(['passed']), opened(null)]).toStrictEqual([[], [2]]);
});

describe('closing all of them at once', () => {
  const before = desk(terminal(1, { group: 1 }), terminal(2, { ...DONE, ...byAgent(1) }), terminal(3, { group: 1, ...byAgent(1) }), terminal(4, { ...DONE, ...byAgent(1) }), terminal(5));
  const { desk: after, effects } = done(command(before, { kind: 'close-finished', terminal: at(3) }));

  it('takes them off the list like any other, each with ten seconds to come back', () => {
    expect([numbers(after.terminals), effects]).toStrictEqual([[1, 3, 5], [2, 4].map((number) => ({ kind: 'close-later', terminal: at(number), afterMs: 10_000 }))]);
    expect((after.leaving ?? []).map(({ terminal: one, together }) => [one.address.number, together])).toStrictEqual([[2, 2], [4, 2]]);
  });

  it('one press brings all of them back, to where they stood', () => {
    const one = done(command(after, { kind: 'let-go', terminal: at(5) })).desk;
    const back = done(command(one, { kind: 'bring-back', terminal: at(4) }));
    expect([numbers(back.desk.terminals), numbers((back.desk.leaving ?? []).map((left) => left.terminal)), back.effects, back.opened]).toStrictEqual([[1, 2, 3, 4], [5], [4, 2].map((number) => ({ kind: 'stay', terminal: at(number) })), at(2)]);
  });

  it('closes nobody when there is none', () => {
    expect(done(command(desk(terminal(1), terminal(2)), { kind: 'close-finished', terminal: at(1) }))).toMatchObject({ desk: desk(terminal(1), terminal(2)), effects: [] });
  });
});
