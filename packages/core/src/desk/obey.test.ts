import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { type Outcome, obey } from './obey';

const HERE: Author = { kind: 'person', at: 'here' };
const NOW = 5000;
const STOPPED: TerminalState = { kind: 'stopped', code: 0, why: null };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });

const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({
  address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, ...over,
});
const desk = (...terminals: readonly Terminal[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals });
const command = (before: Desk, deed: Deed, by: Author = HERE): Outcome => obey(before, { by, deed }, { now: NOW, agents: ['first-agent', 'second-agent'] });

function done(outcome: Outcome): Extract<Outcome, { kind: 'done' }> {
  if (outcome.kind === 'refused') throw new Error(`refused: ${outcome.why}`);
  return outcome;
}
const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);

describe('a new terminal', () => {
  const open: Deed = { kind: 'open', name: 'shop', agent: 'second-agent', folder: '/work/shop' };

  it('goes to the end of the list and has to be started', () => {
    const { desk: after, effects, opened } = done(command(desk(terminal(1)), open));
    expect(after.terminals.map(({ name }) => name)).toStrictEqual(['task 1', 'shop']);
    expect(after.terminals[1]).toStrictEqual({ address: at(10), name: 'shop', agent: 'second-agent', folder: '/work/shop', state: { kind: 'starting' }, since: NOW, conversation: null });
    expect(effects).toStrictEqual([{ kind: 'start', terminal: at(10) }]);
    expect(opened).toStrictEqual(at(10));
  });

  it('never gets the number of one that is gone', () => {
    const first = done(command(desk(), open)).desk;
    const closed = done(command(first, { kind: 'close', terminal: at(10) })).desk;
    expect(done(command(closed, open)).opened).toStrictEqual(at(11));
  });

  it('gets a name of its own', () => {
    const { desk: after } = done(command(desk(terminal(1, { name: 'shop' })), open));
    expect(after.terminals[1]?.name).toBe('shop 2');
  });

  it('is refused for an agent nobody knows', () => {
    expect(why(command(desk(), { ...open, agent: 'third-agent' }))).toBe('This program does not know the agent "third-agent".');
  });
});

describe('from another machine, from a rule and from an agent', () => {
  it.each<[string, Author]>([
    ['a person far away', { kind: 'person', at: 'away' }],
    ['a rule', { kind: 'rule', name: 'after the plan' }],
    ['an agent', { kind: 'agent', terminal: at(1) }],
  ])('%s starts nothing by naming a folder', (_who, by) => {
    const refusal = 'Only a person at this computer can start this.';
    expect(why(command(desk(), { kind: 'open', name: '', agent: 'first-agent', folder: '/' }, by))).toBe(refusal);
    expect(why(command(desk(terminal(1, { state: STOPPED })), { kind: 'restart', terminal: at(1), fresh: false }, by))).toBe(refusal);
  });

  it('an answer to an agent that runs is taken', () => {
    const away: Author = { kind: 'person', at: 'away' };
    expect(done(command(desk(terminal(1)), { kind: 'type', terminal: at(1), text: 'y' }, away)).effects).toStrictEqual([{ kind: 'type', terminal: at(1), text: 'y' }]);
  });
});

describe('closing', () => {
  it('takes the terminal off the list and ends its program', () => {
    const { desk: after, effects } = done(command(desk(terminal(1), terminal(2)), { kind: 'close', terminal: at(1) }));
    expect(after.terminals.map(({ address }) => address.number)).toStrictEqual([2]);
    expect(effects).toStrictEqual([{ kind: 'stop', terminal: at(1) }]);
  });
});

describe('another name', () => {
  it('is trimmed and does not touch anything else', () => {
    const { desk: after, effects } = done(command(desk(terminal(1), terminal(2)), { kind: 'rename', terminal: at(2), name: '  checkout ' }));
    expect(after.terminals).toStrictEqual([terminal(1), terminal(2, { name: 'checkout' })]);
    expect(effects).toStrictEqual([]);
  });

  it('may be the one it has already', () => {
    expect(done(command(desk(terminal(1)), { kind: 'rename', terminal: at(1), name: 'task 1' })).desk.terminals[0]?.name).toBe('task 1');
  });

  it('gets a number when somebody else has it', () => {
    expect(done(command(desk(terminal(1), terminal(2)), { kind: 'rename', terminal: at(2), name: 'task 1' })).desk.terminals[1]?.name).toBe('task 1 2');
  });

  it('cannot be empty', () => {
    expect(why(command(desk(terminal(1)), { kind: 'rename', terminal: at(1), name: '  ' }))).toBe('A name cannot be empty.');
  });
});

describe('another place in the list', () => {
  const three = desk(terminal(1), terminal(2), terminal(3));
  const orderAfter = (number: number, before: number | null): readonly number[] =>
    done(command(three, { kind: 'move', terminal: at(number), before: before === null ? null : at(before) })).desk.terminals.map(({ address }) => address.number);

  it.each<[string, number, number | null, readonly number[]]>([
    ['up', 3, 1, [3, 1, 2]],
    ['down', 1, 3, [2, 1, 3]],
    ['to the end', 1, null, [2, 3, 1]],
    ['where it is already', 2, 3, [1, 2, 3]],
    ['before itself', 2, 2, [1, 2, 3]],
  ])('%s', (_where, number, before, order) => {
    expect(orderAfter(number, before)).toStrictEqual(order);
  });

  it('changes nothing else, and nobody is started or stopped', () => {
    const { desk: after, effects } = done(command(three, { kind: 'move', terminal: at(3), before: at(1) }));
    expect([after, effects]).toStrictEqual([desk(terminal(3), terminal(1), terminal(2)), []]);
  });

  it('is refused when the neighbour was closed meanwhile: nobody knows any more where the person meant', () => {
    expect(why(command(three, { kind: 'move', terminal: at(1), before: at(7) }))).toBe('This terminal is not here any more.');
  });
});

describe('starting again', () => {
  const stopped = desk(terminal(1, { state: STOPPED }));

  it('goes on with the conversation', () => {
    const { desk: after, effects } = done(command(stopped, { kind: 'restart', terminal: at(1), fresh: false }));
    expect(after.terminals).toStrictEqual([terminal(1, { state: { kind: 'starting' }, since: NOW })]);
    expect(effects).toStrictEqual([{ kind: 'start', terminal: at(1) }]);
  });

  it('forgets the conversation when a person wants to start over', () => {
    expect(done(command(stopped, { kind: 'restart', terminal: at(1), fresh: true })).desk.terminals[0]?.conversation).toBeNull();
  });

  it('is refused while the program runs', () => {
    expect(why(command(desk(terminal(1)), { kind: 'restart', terminal: at(1), fresh: false }))).toBe('It is running already.');
  });
});

describe('what cannot be done', () => {
  it.each<Deed>([
    { kind: 'close', terminal: at(7) },
    { kind: 'rename', terminal: at(7), name: 'x' },
    { kind: 'restart', terminal: at(7), fresh: false },
    { kind: 'type', terminal: at(7), text: 'x' },
    { kind: 'type', terminal: { machine: 'work', number: 1 }, text: 'x' },
  ])('$kind with a terminal that is not on this desk', (deed) => {
    expect(why(command(desk(terminal(1)), deed))).toBe('This terminal is not here any more.');
  });

  it('typing into a terminal without a program', () => {
    expect(why(command(desk(terminal(1, { state: STOPPED })), { kind: 'type', terminal: at(1), text: 'x' }))).toBe('Nothing is running here. Start it again first.');
  });
});
