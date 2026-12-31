import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { type News, learn } from './learn';
import { obey } from './obey';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const HERE: Author = { kind: 'person', at: 'here' };
const START: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 12, terminals: [{ address: at(1), name: 'SHOP-101', agent: 'first-agent', folder: '/shop', state: { kind: 'idle' }, since: 1, conversation: null }] };
function does(desk: Desk, deed: Deed, by: Author = HERE): Desk {
  const outcome = obey(desk, { by, deed }, { now: 5000, agents: ['first-agent'], guarded: { 'first-agent': new Set() } });
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const hears = (desk: Desk, ...news: readonly News[]): Desk => news.reduce((now, one) => learn(now, at(12), one, 6000), desk);
/** The first has opened number 12, and that has begun with its first words. */
const OPENED = hears(does(START, { kind: 'open', name: 'the test', agent: 'first-agent', folder: '/tests', words: 'Run the tests' }, { kind: 'agent', terminal: at(1) }), { kind: 'words-taken' }, { kind: 'state', state: { kind: 'working' } });
const RESTED = hears(OPENED, { kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'words', at: 7 });
const ENDED = hears(RESTED, { kind: 'ended', code: 0, why: null });
const hadPerson = ({ terminals }: Desk): Terminal['hadPerson'] => terminals.find(({ address }) => address.number === 12)?.hadPerson;

describe('that the person has taken part in a terminal an agent has opened is known', () => {
  it.each<readonly [string, Desk]>([
    ['they have said something to it', hears(OPENED, { kind: 'answered' })],
    ['they have chosen an answer to what the agent has asked', hears(OPENED, { kind: 'took-part' })],
    ['they have begun to write there, although they have taken it away', hears(RESTED, { kind: 'line', isBegun: true }, { kind: 'line', isBegun: false })],
    ['they have stopped it', hears(OPENED, { kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'stopped', at: 8 })],
    ['they have noted something on it, also when they have taken that away', does(does(RESTED, { kind: 'note', terminal: at(12), note: 'look at this' }), { kind: 'note', terminal: at(12), note: '' })],
    ['they have started its program again', does(ENDED, { kind: 'restart', terminal: at(12), fresh: false })],
    ['they have brought it back', does(does(RESTED, { kind: 'let-go', terminal: at(12) }), { kind: 'bring-back', terminal: at(12) })],
  ])('when %s', (_when, desk) => {
    expect(hadPerson(desk)).toBe(true);
  });

  it.each<readonly [string, Desk]>([
    ['its work has gone on without them', RESTED],
    ['they have only allowed something: its program asks for that, and not the agent', hears(OPENED, { kind: 'state', state: { kind: 'waiting', about: null } }, { kind: 'state', state: { kind: 'working' } })],
    ['they have given it a name', does(RESTED, { kind: 'rename', terminal: at(12), name: 'SHOP-101 test' })],
    ['they have looked at it', hears(RESTED, { kind: 'looked', isComing: true }, { kind: 'left' })],
    ['they have taken away a note that was none', does(RESTED, { kind: 'note', terminal: at(12), note: ' ' })],
    ['it was started again in the morning, as everybody', does(ENDED, { kind: 'restart', terminal: at(12), fresh: false, byItself: true })],
  ])('and not when %s', (_when, desk) => {
    expect(hadPerson(desk)).toBe(false);
  });

  it('nobody asks that of a terminal the person has opened themselves', () => {
    expect(learn(START, at(1), { kind: 'answered' }, 1).terminals[0]?.hadPerson).toBeUndefined();
  });
});
