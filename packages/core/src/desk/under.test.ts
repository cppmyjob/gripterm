import { describe, expect, it } from 'vitest';
import type { Deed } from '../command/command';
import type { Address } from '../terminal/address';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { isUnder } from './groups';
import { type Outcome, obey } from './obey';

const at = (number: number): Address => ({ machine: 'home', number });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, ...over });
const desk = (...terminals: readonly Terminal[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals });
const command = (before: Desk, deed: Deed): Outcome => obey(before, { by: { kind: 'person', at: 'here' }, deed }, { now: 5000, agents: ['first-agent'] });
const after = (before: Desk, ...deeds: readonly Deed[]): Desk => deeds.reduce((now, deed) => { const outcome = command(now, deed); if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome.desk; }, before);
const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);
const open = (under?: Address): Deed => ({ kind: 'open', name: '', agent: 'first-agent', folder: '/work', under });
/** The list by its numbers. In brackets those who belong to the one above. */
const read = ({ terminals }: Desk): string => terminals.map((one) => (isUnder(terminals, one) ? `(${one.address.number})` : `${one.address.number}`)).join(' ');

/** The first, the one the person has put below it, and another one beside them. */
const WITH_ONE = after(desk(terminal(1), terminal(2)), open(at(1)));

describe('a terminal the person puts below another one', () => {
  it('stands in its group, and it is remembered that it has not been opened by itself', () => {
    expect([read(WITH_ONE), WITH_ONE.terminals.map(({ origin }) => origin)]).toStrictEqual(['1 (10) 2', [undefined, { by: 'person' }, undefined]]);
    expect(read(after(WITH_ONE, open(at(10)), open(at(2)), open()))).toBe('1 (10) (11) 2 (12) 13');
    // The one it was meant for has gone meanwhile.
    const alone = after(WITH_ONE, { kind: 'close', terminal: at(2) }, open(at(2)));
    expect([read(alone), alone.terminals.at(-1)?.origin]).toStrictEqual(['1 (10) 11', undefined]);
  });
});

describe('the list with a group in it', () => {
  it('moves the group with its first one, and nobody out of it', () => {
    const three = after(WITH_ONE, open(at(1)));
    expect(read(after(three, { kind: 'move', terminal: at(1), before: null }))).toBe('2 1 (10) (11)');
    expect(read(after(three, { kind: 'move', terminal: at(11), before: at(10) }))).toBe('1 (11) (10) 2');
    expect(why(command(three, { kind: 'move', terminal: at(11), before: null }))).toBe('It belongs to "task 1" and stays below it.');
    expect(why(command(three, { kind: 'move', terminal: at(11), before: at(7) }))).toBe('This terminal is not here any more.');
  });

  it('has another first one when that is closed, until it comes back', () => {
    const without = after(WITH_ONE, open(at(1)), { kind: 'let-go', terminal: at(1) });
    expect([read(without), read(after(without, { kind: 'bring-back', terminal: at(1) }))]).toStrictEqual(['10 (11) 2', '1 (10) (11) 2']);
  });
});
