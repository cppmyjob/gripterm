import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { asName, nameToTell } from './names';
import { type Outcome, obey } from './obey';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: null, ...over });
const desk = (...terminals: readonly Terminal[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals });
const HERE: Author = { kind: 'person', at: 'here' };
function done(before: Desk, deed: Deed, now = 5000): Extract<Outcome, { kind: 'done' }> {
  const outcome = obey(before, { by: HERE, deed }, { now, agents: ['first', 'second'] });
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome;
}

const WHOLE = '01a2c1a8-8e88-7ac0-9c3d-96cd844e0e18';
const open = (over: Partial<Extract<Deed, { kind: 'open' }>> = {}): Deed => ({ kind: 'open', name: '', agent: 'first', folder: '/work/shop', conversation: { id: WHOLE, called: 'look at\n the prices' }, ...over });

describe('a terminal for an earlier conversation', () => {
  it('starts with it and is called as it is. That is nobody\'s word, so the agent hears nothing of it', () => {
    const { desk: after, effects, opened } = done(desk(terminal(1)), open());
    expect(after.terminals[1]).toStrictEqual({ address: at(10), name: 'look at the prices', agent: 'first', folder: '/work/shop', state: { kind: 'starting' }, since: 5000, conversation: { id: WHOLE } });
    expect([effects, opened, after.visited?.[0]?.folder]).toStrictEqual([[{ kind: 'start', terminal: at(10) }], at(10), '/work/shop']);
  });

  it('gets another name when the person writes one, and the agent is to know it', () => {
    const [opened] = done(desk(), open({ name: ' prices ' })).desk.terminals;
    expect(opened).toMatchObject({ name: 'prices', conversation: { id: WHOLE }, written: { conversation: WHOLE } });
    expect(nameToTell(opened ?? terminal(1))).toStrictEqual({ words: 'prices', isKnown: false });
  });

  it('is the one that has it already, also when it is stopped or its agent has told only the beginning of the number', () => {
    const there = desk(terminal(1, { conversation: { id: WHOLE }, agent: 'second' }), terminal(2), terminal(3, { conversation: { id: WHOLE.slice(0, 29) }, state: { kind: 'stopped', code: 0, why: null } }));
    const { desk: after, effects, opened } = done(there, open());
    expect([after === there, effects, opened]).toStrictEqual([true, [], at(3)]);
    expect(done(there, open({ agent: 'second' })).opened).toStrictEqual(at(1));
  });

  it('comes back when it was closed a moment ago', () => {
    const closed = done(desk(terminal(1, { conversation: { id: WHOLE } }), terminal(2)), { kind: 'let-go', terminal: at(1) }).desk;
    const { desk: after, effects, opened } = done(closed, open(), 6000);
    expect([after.terminals.map(({ name }) => name), after.leaving, effects, opened]).toStrictEqual([['task 1', 'task 2'], [], [{ kind: 'stay', terminal: at(1) }], at(1)]);
  });
});

it('what stands in the list of conversations is what the terminal would be called: one line, and no longer than the list has room for', () => {
  expect([asName(' look\n at \u0007 the  prices '), asName('a'.repeat(70)), asName('')]).toStrictEqual(['look at the prices', 'a'.repeat(60), '']);
});
