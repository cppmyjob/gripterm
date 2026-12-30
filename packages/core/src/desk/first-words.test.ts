import { describe, expect, it } from 'vitest';
import type { Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { type News, learn } from './learn';
import { type Outcome, obey } from './obey';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({
  address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, ...over,
});
const desk = (...terminals: readonly Terminal[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals });
const OPEN: Extract<Deed, { kind: 'open' }> = { kind: 'open', name: 'test', agent: 'first-agent', folder: '/work' };
const command = (before: Desk, deed: Deed): Outcome => obey(before, { by: { kind: 'person', at: 'here' }, deed }, { now: 5000, agents: ['first-agent'] });
const deskAfter = (outcome: Outcome): Desk => { if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome.desk; };
const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);

const OPENED = deskAfter(command(desk(), { ...OPEN, words: '  /run-it SHOP-101\u200B\n' }));
const told = (before: Desk, ...news: readonly News[]): Desk => news.reduce((now, one) => learn(now, at(10), one, 6000), before);
const words = ({ terminals }: Desk): unknown => terminals.at(-1)?.firstWords;
const TAKEN: News = { kind: 'words-taken' };
const ENDED: News = { kind: 'ended', code: 1, why: null };

describe('the first words of a new terminal', () => {
  it('wait there for its agent, as the person has seen them. None leave no trace', () => {
    expect(words(OPENED)).toBe('/run-it SHOP-101');
    for (const none of [{}, { words: undefined }, { words: ' \n' }]) expect(Object.keys(deskAfter(command(desk(), { ...OPEN, ...none })).terminals[0] ?? {})).not.toContain('firstWords');
  });

  it('somebody waits for the answer to them, as to any others, also while a command still runs', () => {
    const over = told(OPENED, { kind: 'state', state: { kind: 'working' } }, TAKEN, { kind: 'state', state: { kind: 'background' } }, { kind: 'turn-over', how: 'words', at: 7 });
    expect(over.terminals.at(-1)?.reason).toStrictEqual({ kind: 'unseen', since: 7, isUrgent: true });
  });

  it('that cannot be given open nothing, and it is said why', () => {
    expect(why(command(desk(), { ...OPEN, words: 'a'.repeat(9000) }))).toMatch(/^At most 8000 signs can go with the start\./u);
  });

  it('are not lost on somebody who has this conversation already: the person hears who that is', () => {
    const taken = { ...OPEN, conversation: { id: 'c1', called: 'the shop' } };
    expect(why(command(desk(terminal(1)), { ...taken, words: 'go on' }))).toBe('This conversation is open already, in "task 1". Write your words there.');
    expect(command(desk(terminal(1)), { ...taken, words: ' ' })).toMatchObject({ kind: 'done', opened: at(1) });
  });

  it('are gone when the agent has taken them, and that changes nothing where there are none', () => {
    const taken = told(OPENED, TAKEN);
    expect([words(taken), told(taken, TAKEN) === taken]).toStrictEqual([null, true]);
  });

  it('go with the next start when the agent has ended before it has taken them, and only then', () => {
    const again = (before: Desk): Desk => deskAfter(command(before, { kind: 'restart', terminal: at(10), fresh: false }));
    expect([told(OPENED, ENDED), told(OPENED, TAKEN, ENDED)].map((ended) => words(again(ended)))).toStrictEqual(['/run-it SHOP-101', null]);
  });
});
