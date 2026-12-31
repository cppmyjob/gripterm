import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from './desk';
import { closingOf, toClose } from './finished';
import { type News, learn } from './learn';
import { obey } from './obey';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const HERE: Author = { kind: 'person', at: 'here' };
const agentIn = (number: number): Author => ({ kind: 'agent', terminal: at(number) });
const START: Desk = {
  machine: { id: 'home', name: 'Home' }, nextNumber: 12,
  terminals: [{ address: at(1), name: 'SHOP-101', agent: 'first-agent', folder: '/shop', state: { kind: 'idle' }, since: 1, conversation: null, isDone: true }],
};
function does(desk: Desk, deed: Deed, by: Author = HERE): Desk {
  const outcome = obey(desk, { by, deed }, { now: 5000, agents: ['first-agent'], guarded: { 'first-agent': new Set() } });
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const hears = (desk: Desk, number: number, ...news: readonly News[]): Desk => news.reduce((now, one) => learn(now, at(number), one, 6000), desk);
type Opening = Extract<Deed, { kind: 'open' }>;
const opens = (over: Partial<Opening> = {}): Opening => ({ kind: 'open', name: 'the test', agent: 'first-agent', folder: '/tests', words: 'Run the tests', answers: ['passed', 'failed'], closes: true, ...over });
/** The first has opened number 12, and that has begun with its first words. */
const opened = (over: Partial<Opening> = {}, by = agentIn(1)): Desk => hears(does(START, opens(over), by), 12, { kind: 'words-taken' }, { kind: 'state', state: { kind: 'working' } });
type Over = Extract<News, { kind: 'turn-over' }>;
const rests = (over: Partial<Over> = {}, kind: 'background' | 'idle' = 'idle'): readonly News[] => [{ kind: 'state', state: { kind } }, { kind: 'turn-over', how: 'words', at: 7, ...over }];
const answers = (desk: Desk, number = 12): Desk => does(desk, { kind: 'answer', terminal: at(number), answer: 'passed' }, agentIn(number));
const numbers = (desk: Desk): readonly number[] => toClose(desk).map(({ number }) => number);
const closing = ({ terminals }: Desk): ReturnType<typeof closingOf> => { const one = terminals.find(({ address }) => address.number === 12); return one === undefined ? null : closingOf(terminals, one); };

/** Number 12 has opened one in the days when it still could. */
const withAnOldOne = (desk: Desk): Desk => ({ ...desk, terminals: [...desk.terminals, { address: at(20), name: 'older', agent: 'first-agent', folder: '/', state: { kind: 'working' }, since: 1, conversation: null, group: 1, origin: { by: 'agent', number: 12, name: 'the test' } }] });

describe('a terminal that is to close by itself', () => {
  it('does so when its answer is given and its turn is over, whatever it has left running there, and also when its program has ended, in the middle of that turn or later', () => {
    const answered = answers(opened());
    const ended: News = { kind: 'ended', code: -1, why: null };
    expect([answered, hears(answered, 12, ...rests()), hears(answered, 12, ...rests({}, 'background')), hears(answered, 12, ...rests(), ended), hears(answered, 12, ended)].map(numbers)).toStrictEqual([[], [12], [12], [12], [12]]);
  });

  it('does so without an answer when nobody waits for one, and not while a command runs there: its end brings the agent back to work', () => {
    const alone = opened({ answers: [] });
    expect([hears(alone, 12, ...rests()), hears(alone, 12, ...rests({}, 'background'))].map(numbers)).toStrictEqual([[12], []]);
  });

  it.each<readonly [string, Desk]>([
    ['it has not answered yet', hears(opened(), 12, ...rests())],
    ['it has ended with a question', hears(answers(opened()), 12, ...rests({ how: 'question' }))],
    ['its service has refused', hears(answers(opened()), 12, ...rests({ how: 'silent', isRefused: true }))],
    ['the person has stopped it', hears(answers(opened()), 12, ...rests({ how: 'stopped' }))],
    ['its program has fallen before it has answered', hears(opened(), 12, { kind: 'ended', code: 1, why: null })],
    ['the one that waits for its answer is closed, so that nobody would hear what came of it', hears(does(opened(), { kind: 'close', terminal: at(1) }), 12, ...rests())],
    ['the one that has opened it is closed, although it has asked for no answer', hears(does(opened({ answers: [] }), { kind: 'close', terminal: at(1) }), 12, ...rests())],
    ['the one that waits for its answer has gone on to another conversation', hears(hears(opened(), 1, { kind: 'conversation', id: 'a' }, { kind: 'conversation', id: 'other', byThePerson: true }), 12, ...rests())],
    ['the person has said something there', hears(answers(opened()), 12, { kind: 'answered' }, ...rests())],
    ['the person has begun to write there', hears(answers(opened()), 12, ...rests(), { kind: 'line', isBegun: true })],
    ['the person has noted something on it', hears(does(answers(opened()), { kind: 'note', terminal: at(12), note: 'look at this' }), 12, ...rests())],
    ['one that it has opened itself, before that was forbidden, is not done', hears(withAnOldOne(answers(opened())), 12, ...rests())],
    ['the person has brought it back', does(does(hears(answers(opened()), 12, ...rests()), { kind: 'let-go', terminal: at(12) }), { kind: 'bring-back', terminal: at(12) })],
    ['the person has started its program again', does(hears(answers(opened()), 12, ...rests(), { kind: 'ended', code: 0, why: null }), { kind: 'restart', terminal: at(12), fresh: false })],
    ['the person has gone to another conversation there', hears(answers(opened()), 12, ...rests(), { kind: 'conversation', id: 'one' }, { kind: 'conversation', id: 'other', byThePerson: true })],
    ['its own program asks something', hears(answers(opened()), 12, ...rests(), { kind: 'state', state: { kind: 'waiting', about: null } })],
    ['nobody has said that it is to close', hears(answers(opened({ closes: undefined })), 12, ...rests())],
    ['it was the person who has opened it', hears(opened({ answers: undefined }, HERE), 12, ...rests())],
  ])('stays when %s', (_why, desk) => {
    expect(numbers(desk)).toStrictEqual([]);
  });

  it('is said to do so later, or now, only as long as that is true', () => {
    const working = opened();
    expect([working, hears(working, 12, ...rests()), hears(answers(working), 12, ...rests()), hears(answers(working), 12, ...rests({}, 'background'))].map(closing)).toStrictEqual(['later', 'later', 'now', 'now']);
    // Whoever was to hear of it has gone, or has gone on to something else.
    const goes: News = { kind: 'conversation', id: 'other', byThePerson: true };
    const [left, elsewhere] = [does(working, { kind: 'close', terminal: at(1) }), hears(working, 1, { kind: 'conversation', id: 'a' }, goes)];
    const [ended, noted] = [hears(working, 1, { kind: 'ended', code: 0, why: null }), does(working, { kind: 'note', terminal: at(12), note: 'look at this' })];
    expect([left, elsewhere, does(ended, { kind: 'restart', terminal: at(1), fresh: true }), noted, opened({ closes: undefined })].map(closing)).toStrictEqual([null, null, null, null, null]);
    // With its answer given it closes also without them.
    expect(closing(does(answers(working), { kind: 'close', terminal: at(1) }))).toBe('later');
  });
});
