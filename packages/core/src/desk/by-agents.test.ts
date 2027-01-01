import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { isUnder } from './groups';
import { type Outcome, obey } from './obey';
import { whatItDoes } from './room';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, ...over });
const desk = (...terminals: readonly Terminal[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 50, terminals });
const agentIn = (number: number): Author => ({ kind: 'agent', terminal: at(number) });
const command = (before: Desk, deed: Deed, by = agentIn(1)): Outcome => obey(before, { by, deed }, { now: 5000, agents: ['first-agent', 'second-agent'], guarded: { 'second-agent': new Set(['model']) } });
const deskAfter = (outcome: Outcome): Desk => { if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome.desk; };
const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);
const open = (over: Partial<Extract<Deed, { kind: 'open' }>> = {}): Deed => ({ kind: 'open', name: 'the test', agent: 'second-agent', folder: '/tests', words: '/run-it SHOP-101', ...over });
const read = ({ terminals }: Desk): string => terminals.map((one) => (isUnder(terminals, one) ? `(${one.address.number})` : `${one.address.number}`)).join(' ');

describe('a terminal an agent opens', () => {
  it('stands at the end of its group, starts with these words, and it is remembered who has opened it and what that was called', () => {
    const after = deskAfter(command(desk(terminal(1, { name: 'SHOP-101' }), terminal(2)), open({ answers: ['passed', 'failed'] })));
    expect(read(after)).toBe('1 (50) 2');
    expect(after.terminals[1]).toMatchObject({ name: 'the test', agent: 'second-agent', folder: '/tests', firstWords: '/run-it SHOP-101', origin: { by: 'agent', number: 1, name: 'SHOP-101' }, expects: ['passed', 'failed'], written: { name: 'the test' } });
  });

  it('opens none itself as long as the one that has opened it is there: it asks that one. After that it stands for itself', () => {
    const HERE: Author = { kind: 'person', at: 'here' };
    const after = deskAfter(command(desk(terminal(1), terminal(2)), open()));
    const from = (before: Desk): string | null => why(command(before, open(), agentIn(50)));
    expect(from(after)).toBe('Another agent has opened this terminal, so none is opened from here. Ask that one in t1 for it: call send_message.');
    const NOBODY = 'Another agent has opened this terminal, so none is opened from here. Nobody is in t1 any more to ask for it. Tell the person.';
    const ended = { ...after, terminals: after.terminals.map((one) => (one.address.number === 1 ? { ...one, state: { kind: 'stopped', code: 0, why: null } as const } : one)) };
    // One that is closed may come back for ten seconds.
    expect([from(ended), from(deskAfter(command(after, { kind: 'let-go', terminal: at(1) }, HERE)))]).toStrictEqual([NOBODY, NOBODY]);
    const alone = deskAfter(command(deskAfter(command(after, { kind: 'close', terminal: at(1) }, HERE)), open(), agentIn(50)));
    expect([read(alone), alone.terminals[1]?.origin]).toStrictEqual(['50 (51) 2', { by: 'agent', number: 50, name: 'the test' }]);
  });

  it('needs a name, and one that somebody has gets a number, also when that one was closed a moment ago', () => {
    expect(why(command(desk(terminal(1)), open({ name: ' ' })))).toBe('Give the terminal a name: one line of at most 60 signs.');
    const closed = deskAfter(command(desk(terminal(1), terminal(2, { name: 'the test' })), { kind: 'let-go', terminal: at(2) }, { kind: 'person', at: 'here' }));
    expect(deskAfter(command(closed, open())).terminals[1]?.name).toBe('the test 2');
  });

  it('is called as much of what the agent has written as the list has room for: also its program and the disk get no more', () => {
    const [, made] = deskAfter(command(desk(terminal(1)), open({ name: `the\ntest ${'x'.repeat(40_000)}` }))).terminals;
    expect([made?.name, made?.written?.name]).toStrictEqual(Array(2).fill(`the test ${'x'.repeat(51)}`));
  });

  it('has no name that looks like another one, like none, or stands in another order than it is written', () => {
    const named = (name: string): Outcome => command(desk(terminal(1, { name: 'SHOP-101' })), open({ name }));
    expect(deskAfter(named('SHOP-101\u200B')).terminals[1]?.name).toBe('SHOP-101 2');
    expect([why(named('\u200B')), why(named('\u202Eabc'))]).toStrictEqual(['Give the terminal a name: one line of at most 60 signs.', 'These words hold hidden signs that change their order on the screen. Write them without these signs.']);
  });

  it('goes on with no conversation of the person, and stands below nobody else', () => {
    const after = deskAfter(command(desk(terminal(1), terminal(2)), open({ conversation: { id: 'c2', called: 'x' }, under: at(2) })));
    expect([read(after), after.terminals[1]?.conversation]).toStrictEqual(['1 (50) 2', null]);
  });

  it.each([[['two words']], [['']], [['a-b']], [Array.from({ length: 9 }, (_, number) => `n${number}`)], [['a'.repeat(17)]]])('is not opened for answers nobody can give in one word: %j', (answers) => {
    expect(why(command(desk(terminal(1)), open({ answers })))).toBe('Wait for at most 8 answers, each of them one word of at most 16 letters or digits, for example passed and failed.');
  });

  it('begins with nothing that changes what belongs to the person, and with a sentence where nobody knows what would. A whole text belongs into a file', () => {
    expect(why(command(desk(terminal(1)), open({ words: 'a'.repeat(9000) })))).toMatch(/^At most 8000 signs can go at once\./u);
    expect([open({ words: ' \u200B/model best' }), open({ agent: 'first-agent' })].map((deed) => why(command(desk(terminal(1)), deed)))).toStrictEqual([
      'The first words cannot begin with "/model": it changes the settings, the account or the rights of the person. Tell them what you wanted it for.', 'For this agent the first words have to begin with a letter or a digit.',
    ]);
  });

  it('is not opened by one that is gone', () => {
    expect(why(command(desk(terminal(2)), open()))).toBe('This terminal is not here any more.');
  });
});

describe('how many agents may open', () => {
  const by = (number: number, over: Partial<Terminal> = {}): Terminal => terminal(number, { group: 1, origin: { by: 'agent', number: 1, name: 'task 1' }, ...over });
  const stopped: TerminalState = { kind: 'stopped', code: 1, why: null };
  const eight: readonly Partial<Terminal>[] = [
    { state: { kind: 'working' } }, { state: { kind: 'waiting', about: null } }, { reason: { kind: 'asks', since: 1 }, isDone: true }, {}, { state: { kind: 'background' }, isDone: true }, { state: stopped }, { isDone: true, note: 'waits for Ben' }, { isDone: true, begun: true },
  ];

  it('not more than eight that have not done their work, and it is said who they are and what each of them does', () => {
    const full = desk(terminal(1, { group: 1 }), ...eight.map((over, place) => by(10 + place, over)));
    expect(why(command(full, open()))).toBe('8 terminals that agents have opened are not done yet, and that is the most: "task 10" is working, "task 11" waits for the person, "task 12" has asked the person something, "task 13" has not begun or was stopped, "task 14" has a command running, "task 15" has ended, "task 16" has a note of the person, "task 17" has something begun in its line. Do not try again. Tell the person.');
    const one = { ...full, terminals: full.terminals.map((other) => (other.address.number === 10 ? { ...other, state: { kind: 'idle' } as const, isDone: true } : other)) };
    expect(command(one, open()).kind).toBe('done');
  });

  it.each<[string, Partial<Terminal>, Partial<Terminal>]>([
    ['was refused by its service', { isDone: true, isRefused: true }, {}],
    ['waits until the person lets it write on', { held: [{ to: 1, text: 'x', since: 1 }] }, {}],
    ['is about to read what others have written to it', { mail: [{ from: 1, text: 'x' }] }, {}],
    ['waits for a reply of the one who has opened it', { wrote: 'asked' }, { state: { kind: 'working' } }],
    ['has come to an end without the answer that is waited for', { expects: ['passed'] }, {}],
    ['waits for those it has opened itself', {}, {}],
  ])('and what holds one of them that is at rest: it %s', (words, over, opener) => {
    const one = by(10, { isDone: true, ...over });
    expect(whatItDoes([terminal(1, { group: 1, ...opener }), one], one)).toBe(`"task 10" ${words}`);
  });

  it('those the person has put there do not count, and neither do the ones that stand alone', () => {
    const many = desk(terminal(1, { group: 1 }), ...Array.from({ length: 12 }, (_, place) => terminal(10 + place, { group: 1, origin: { by: 'person' }, state: { kind: 'working' } })), ...Array.from({ length: 12 }, (_, place) => terminal(30 + place)));
    expect(command(many, open()).kind).toBe('done');
  });

  it('and not more than thirty in all, however quickly they are done', () => {
    const many = (count: number): Desk => desk(terminal(1, { group: 1 }), ...Array.from({ length: count }, (_, place) => by(10 + place, { isDone: true })));
    expect([command(many(29), open()).kind, why(command(many(30), open()))]).toStrictEqual(['done', 'There are 30 terminals already that agents have opened. The person has to close some of them first.']);
  });
});

describe('everything else an agent may want', () => {
  it.each<Deed>([
    { kind: 'type', terminal: at(2), text: 'y' }, { kind: 'put', terminal: at(2), text: 'go on', send: true }, { kind: 'close', terminal: at(2) }, { kind: 'let-go', terminal: at(1) }, { kind: 'rename', terminal: at(1), name: 'x' },
    { kind: 'restart', terminal: at(2), fresh: false }, { kind: 'forget-folder', folder: '/' }, { kind: 'bring-back', terminal: at(2) }, { kind: 'close-finished', terminal: at(1) }, { kind: 'dismiss', terminal: at(1) }, { kind: 'close-wanted', terminal: at(1) },
  ])('is refused, also in its own terminal: $kind', (deed) => {
    expect(why(command(desk(terminal(1), terminal(2)), deed))).toBe('An agent can open a terminal, answer the one who has opened its own, write to that one and to those it has opened, close those, and say at which stage it is. Everything else is for the person.');
  });
});
