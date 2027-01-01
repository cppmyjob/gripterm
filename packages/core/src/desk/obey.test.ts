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
    expect(after.terminals[1]).toStrictEqual({ address: at(10), name: 'shop', agent: 'second-agent', folder: '/work/shop', state: { kind: 'starting' }, since: NOW, conversation: null, isSilent: true, written: { name: 'shop', at: NOW, conversation: null, isKnown: false } });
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

  it('its folder is offered for the next one: the last one first, each once, and not more than ten', () => {
    const folders = (before: Desk): readonly unknown[] => (before.visited ?? []).map(({ folder, at: when }) => [folder, when]);
    // Nobody has noted down where these were started, or when.
    const first = done(command(desk(terminal(1, { folder: '/old' }), terminal(2), terminal(3, { folder: '/old' })), open)).desk;
    expect(folders(first)).toStrictEqual([['/work/shop', NOW], ['/old', null], ['/work', null]]);
    expect(folders(done(command(first, { ...open, folder: '/old/' })).desk)).toStrictEqual([['/old/', NOW], ['/work/shop', NOW], ['/work', null]]);
    const many = Array.from({ length: 12 }, (_, number) => `/${number}`).reduce((before, folder) => done(command(before, { ...open, folder })).desk, first);
    expect([many.visited?.length, many.visited?.at(-1)?.folder]).toStrictEqual([10, '/2']);
  });

  it('a folder that is taken off that list comes back when a terminal is started there', () => {
    const first = done(command(desk(terminal(1), terminal(2, { folder: '/api' })), { kind: 'forget-folder', folder: '/work' })).desk;
    expect([first.visited, first.terminals.length]).toStrictEqual([[{ folder: '/api', at: null }], 2]);
    expect(done(command(first, { ...open, folder: '/work' })).desk.visited?.map(({ folder }) => folder)).toStrictEqual(['/work', '/api']);
  });

  it('is refused for an agent nobody knows', () => {
    expect(why(command(desk(), { ...open, agent: 'third-agent' }))).toBe('This program does not know the agent "third-agent".');
  });
});

describe('from another machine, from a rule and from an agent', () => {
  const ONLY_HERE = 'Only a person at this computer can start this.';
  it.each<[string, Author, string, string]>([
    ['a person far away', { kind: 'person', at: 'away' }, ONLY_HERE, ONLY_HERE],
    ['a rule', { kind: 'rule', name: 'after the plan' }, ONLY_HERE, ONLY_HERE],
    ['an agent that is gone', { kind: 'agent', terminal: at(7) }, 'This terminal is not here any more.', 'An agent can open a terminal, answer the one who has opened its own, write to that one and to those it has opened, close those, and say at which stage it is. Everything else is for the person.'],
  ])('%s starts nothing by naming a folder', (_who, by, opening, again) => {
    expect(why(command(desk(), { kind: 'open', name: '', agent: 'first-agent', folder: '/' }, by))).toBe(opening);
    expect(why(command(desk(terminal(1, { state: STOPPED })), { kind: 'restart', terminal: at(1), fresh: false }, by))).toBe(again);
  });

  it('an answer to an agent that runs is taken', () => {
    const away: Author = { kind: 'person', at: 'away' };
    expect(done(command(desk(terminal(1)), { kind: 'type', terminal: at(1), text: 'y' }, away)).effects).toStrictEqual([{ kind: 'type', terminal: at(1), text: 'y' }]);
  });
});

describe('letting go', () => {
  const [first, second, third] = [terminal(1), terminal(2, { name: 'shop' }), terminal(3)];
  const without = done(command(desk(first, second, third), { kind: 'let-go', terminal: at(2) }));
  const names = (one: Desk): readonly string[] => one.terminals.map(({ name }) => name);

  it('takes the terminal off the list, and its program goes on for ten seconds', () => {
    expect([names(without.desk), without.desk.leaving, without.effects]).toStrictEqual([['task 1', 'task 3'], [{ terminal: second, below: [at(3)], since: NOW }], [{ kind: 'close-later', terminal: at(2), afterMs: 10_000 }]]);
  });

  it('can be taken back until then: the terminal is as it was, where it stood', () => {
    const { desk: after, effects, opened } = done(command(without.desk, { kind: 'bring-back', terminal: at(2) }));
    expect([after.terminals, after.leaving, effects, opened]).toStrictEqual([[first, second, third], [], [{ kind: 'stay', terminal: at(2) }], at(2)]);
    expect(why(command(after, { kind: 'bring-back', terminal: at(2) }))).toBe('This terminal is not here any more.');
  });

  it('two that stood one above the other come back to their places, whoever comes first', () => {
    const both = done(command(done(command(desk(first, second, third), { kind: 'let-go', terminal: at(1) })).desk, { kind: 'let-go', terminal: at(2) })).desk;
    for (const [one, other] of [[1, 2], [2, 1]] as const) {
      const half = done(command(both, { kind: 'bring-back', terminal: at(one) })).desk;
      expect([names(half).at(-1), names(done(command(half, { kind: 'bring-back', terminal: at(other) })).desk)]).toStrictEqual(['task 3', ['task 1', 'shop', 'task 3']]);
    }
  });

  it('comes back to the end when its neighbour has gone, and with a number when somebody has its name', () => {
    const alone = done(command(without.desk, { kind: 'close', terminal: at(3) })).desk;
    const taken = done(command(alone, { kind: 'rename', terminal: at(1), name: 'shop' })).desk;
    expect(names(done(command(taken, { kind: 'bring-back', terminal: at(2) })).desk)).toStrictEqual(['shop', 'shop 2']);
  });

  it('is over when it is closed for good, and nothing else can be done with the terminal meanwhile', () => {
    expect(why(command(without.desk, { kind: 'type', terminal: at(2), text: 'y' }))).toBe('This terminal is not here any more.');
    const { desk: after, effects } = done(command(without.desk, { kind: 'close', terminal: at(2) }));
    expect([after.leaving, effects]).toStrictEqual([[], [{ kind: 'stop', terminal: at(2) }]]);
  });
});

describe('closing', () => {
  it('takes the terminal off the list and ends its program', () => {
    const { desk: after, effects } = done(command(desk(terminal(1), terminal(2)), { kind: 'close', terminal: at(1) }));
    expect(after.terminals.map(({ address }) => address.number)).toStrictEqual([2]);
    expect(effects).toStrictEqual([{ kind: 'stop', terminal: at(1) }]);
  });
});

describe('folders beside the one a terminal was opened in', () => {
  const folder = (kind: 'add-folder' | 'drop-folder', where: string, before = desk(terminal(1))): Outcome => command(before, { kind, terminal: at(1), folder: where });

  it('are added and taken away, and nothing is started for that', () => {
    const added = done(folder('add-folder', '/api'));
    expect([added.effects, added.desk.terminals[0]?.places]).toStrictEqual([[], { added: ['/api'], found: [], dropped: [] }]);
    expect(done(folder('drop-folder', '/api', added.desk)).desk.terminals[0]?.places).toStrictEqual({ added: [], found: [], dropped: ['/api'] });
  });

  it('those that have come by themselves are no news any more when the person knows of them', () => {
    const before = desk(terminal(1, { places: { added: [], found: ['/api', '/web'], dropped: [], unseen: ['/web'] } }), terminal(2));
    const after = done(command(before, { kind: 'seen-folders', terminal: at(1) }));
    expect([after.effects, after.desk.terminals.map(({ places }) => places)]).toStrictEqual([[], [{ added: [], found: ['/api', '/web'], dropped: [] }, undefined]]);
    expect(done(command(before, { kind: 'seen-folders', terminal: at(2) })).desk).toStrictEqual(before);
  });

  it('the one it was opened in stays, and so does the project around it', () => {
    expect([why(folder('drop-folder', '/work')), why(folder('drop-folder', '/'))]).toStrictEqual(Array.from({ length: 2 }, () => 'The terminal was opened in this folder, so it stays.'));
  });

  it('there is an end to how many can be added', () => {
    const added = Array.from({ length: 20 }, (_, number) => `/${number}`);
    expect(why(folder('add-folder', '/one-more', desk(terminal(1, { places: { added, found: [], dropped: [] } }))))).toBe('You have added 20 folders here. Take one away first.');
  });
});

describe('another name', () => {
  it('is trimmed and does not touch anything else', () => {
    const { desk: after, effects } = done(command(desk(terminal(1), terminal(2)), { kind: 'rename', terminal: at(2), name: '  checkout ' }));
    expect(after.terminals).toStrictEqual([terminal(1), terminal(2, { name: 'checkout', written: { name: 'checkout', at: NOW, conversation: 'c2', isKnown: false } })]);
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

describe('words for the line of an agent', () => {
  const put = (state: TerminalState, text = 'go on', send = true): Outcome => command(desk(terminal(1, { state })), { kind: 'put', terminal: at(1), text, send });

  it.each<[TerminalState['kind'], boolean, boolean]>([['idle', true, true], ['background', true, true], ['working', false, true], ['waiting', false, false], ['starting', false, false], ['unclear', false, false], ['stopped', false, false]])('while it is %s: they can be sent %s, and only put there %s', (kind, sent, there) => {
    const state = { kind, about: null, code: null, why: null } as TerminalState;
    expect([put(state).kind, put(state, 'C:\\a.md', false).kind]).toStrictEqual([sent ? 'done' : 'refused', there ? 'done' : 'refused']);
  });

  it('are put there as they are, and nothing on the desk changes', () => {
    const { desk: after, effects } = done(put({ kind: 'idle' }));
    expect([after, effects]).toStrictEqual([desk(terminal(1)), [{ kind: 'put', terminal: at(1), text: 'go on', send: true }]]);
    expect(why(put({ kind: 'working' }))).toBe('The agent is still working. Send it when its turn is over.');
    expect(why(put({ kind: 'waiting', about: null }, 'x', false))).toBe('The agent asks something. Answer it in its terminal first.');
  });

  it.each(['', '  ', 'one\ntwo', 'a\u001B[A'])('are one line, and no key hides in them: %j', (text) => {
    expect(why(put({ kind: 'idle' }, text, false))).toBe('Only a line of text can be put there.');
  });

  it('are not too long to be shown as they are. A path can be longer', () => {
    expect([put({ kind: 'idle' }, 'a'.repeat(500)).kind, why(put({ kind: 'idle' }, 'a'.repeat(501))), put({ kind: 'idle' }, 'a'.repeat(501), false).kind]).toStrictEqual(['done', 'At most 500 signs can be sent from here. Write longer ones in the terminal.', 'done']);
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
