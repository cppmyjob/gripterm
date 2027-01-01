import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { type News, learn } from './learn';
import { type Outcome, obey } from './obey';
import { inVain } from './owed';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `old-${number}` }, ...over });
const HERE: Author = { kind: 'person', at: 'here' };
const command = (before: Desk, deed: Deed, by: Author = HERE): Outcome => obey(before, { by, deed }, { now: 5000, agents: [] });
const does = (before: Desk, deed: Deed, by: Author = HERE): Desk => { const outcome = command(before, deed, by); if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome.desk; };
const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);
const hears = (before: Desk, number: number, ...news: readonly News[]): Desk => news.reduce((now, one) => learn(now, at(number), one, 6000), before);
const answer = (word: string, number = 12): readonly [Deed, Author] => [{ kind: 'answer', terminal: at(number), answer: word }, { kind: 'agent', terminal: at(number) }];
const of = ({ terminals }: Desk, number: number): Terminal | undefined => terminals.find(({ address }) => address.number === number);
const owed = (desk: Desk): unknown => (of(desk, 1)?.owed ?? []).map((one) => `${one.from}: ${one.answer ?? 'stopped'}`);

/** Some seconds later. Whoever looks as if it had stopped still does so, and one is told of after the other. */
const later = (desk: Desk): Desk => { const [first] = inVain(desk); return first === undefined ? desk : later(learn(desk, first, { kind: 'in-vain' }, 9000)); };
const numbers = (desk: Desk): readonly number[] => inVain(desk).map(({ number }) => number);

/** The first has opened number 12 and waits for one of these words. */
const WAITS: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 50, terminals: [terminal(1, { group: 1 }), terminal(12, { group: 1, origin: { by: 'agent', number: 1, name: 'task 1' }, expects: ['passed', 'failed'] }), terminal(2)] };
const ENDS: News = { kind: 'ended', code: 1, why: null };
const WORKS: readonly News[] = [{ kind: 'state', state: { kind: 'working' } }, { kind: 'state', state: { kind: 'idle' } }];
const over = (how: Extract<News, { kind: 'turn-over' }>['how']): News => ({ kind: 'turn-over', how, at: 7 });
const chooses = (id: string): News => ({ kind: 'conversation', id, byThePerson: true });

describe('an answer', () => {
  it('is one of the words somebody waits for, given once, and that one has to be told', () => {
    const answered = does(WAITS, ...answer(' Failed '));
    expect([owed(answered), of(answered, 12)?.expects]).toStrictEqual([['12: failed'], null]);
    expect(why(command(answered, ...answer('failed')))).toBe('Nobody waits for an answer of this terminal, or it was given already.');
  });

  it('is refused when nobody waits for it, and it is said for which ones they do', () => {
    expect(why(command(WAITS, ...answer('maybe')))).toBe('Nobody waits for that. One of these is expected: passed, failed. When none of them fits, give none.');
    expect([why(command(WAITS, ...answer('passed', 2))), why(command(WAITS, answer('passed')[0], { kind: 'agent', terminal: at(2) }))]).toStrictEqual(['Nobody waits for an answer of this terminal, or it was given already.', 'An agent can open a terminal, answer the one who has opened its own, write to that one and to those it has opened, close those, and say at which stage it is. Everything else is for the person.']);
  });

  it('is no news any more when it was told, or when the person has said it', () => {
    const two = { ...WAITS, terminals: WAITS.terminals.map((one) => (one.address.number === 1 ? { ...one, owed: [{ from: 12, answer: 'failed' }, { from: 13, answer: null }] } : one)) };
    expect([owed(hears(two, 1, { kind: 'heard', from: 12 })), owed(does(two, { kind: 'drop-owed', terminal: at(1), from: 13 })), owed(hears(two, 1, { kind: 'heard', from: 99 }))]).toStrictEqual([['13: stopped'], ['12: failed'], ['12: failed', '13: stopped']]);
  });
});

describe('an answer that nobody has heard yet', () => {
  const again = (desk: Desk): Desk => does(desk, { kind: 'write', terminal: at(1), to: 12, text: 'Test it again' }, { kind: 'agent', terminal: at(1) });
  const read = (desk: Desk): Desk => does(desk, { kind: 'read', terminal: at(12) }, { kind: 'agent', terminal: at(12) });
  const ASKED: Desk = { ...WAITS, terminals: WAITS.terminals.map((one) => (one.address.number === 12 ? { ...one, answers: ['passed', 'failed'] } : one)) };

  it('is told all the same when the next one comes, or none', () => {
    const asked = again(does(ASKED, ...answer('failed')));
    expect([owed(does(asked, ...answer('passed'))), owed(does(asked, { kind: 'close', terminal: at(12) }))]).toStrictEqual([['12: failed', '12: passed'], ['12: failed', '12: stopped']]);
  });

  it('is still to be told when it is written to again after it has stopped: only that it has stopped is not true any more', () => {
    const stopped = later(hears(read(again(does(ASKED, ...answer('failed')))), 12, ...WORKS, over('words')));
    expect([owed(stopped), owed(again(stopped))]).toStrictEqual([['12: failed', '12: stopped'], ['12: failed']]);
  });

  it('does not take the place of the one to a message that was not read when it was given', () => {
    const first = does(again(ASKED), ...answer('failed'));
    expect(of(first, 12)?.expects).toStrictEqual(['passed', 'failed']);
    // That it has stopped was said before, and is to be said again when nothing comes of the message.
    const stopped = later(hears(ASKED, 12, ...WORKS, over('words')));
    const both = does(again(stopped), ...answer('failed'));
    expect([of(stopped, 12)?.saidStop, of(both, 12)?.saidStop, of(does({ ...both, terminals: both.terminals.map((one) => (one.address.number === 12 ? { ...one, saidStop: true } : one)) }, ...answer('failed')), 12)?.saidStop]).toStrictEqual([true, false, false]);
    expect(of(does(read(first), ...answer('passed')), 12)?.expects).toBeNull();
  });
});

describe('whoever stops without an answer', () => {
  it('has done its work or has ended, and still has some seconds later. That is told once, and an answer that comes after all takes its place', () => {
    const done = later(hears(WAITS, 12, ...WORKS, over('words')));
    expect([owed(done), owed(later(hears(WAITS, 12, ENDS)))]).toStrictEqual([['12: stopped'], ['12: stopped']]);
    const again = later(hears(done, 12, ...WORKS, over('silent'), ENDS));
    expect([owed(again), owed(does(again, ...answer('passed')))]).toStrictEqual([['12: stopped'], ['12: passed']]);
  });

  it('or was closed, and cannot come back any more', () => {
    const left = does(WAITS, { kind: 'let-go', terminal: at(12) });
    expect([owed(later(left)), owed(does(left, { kind: 'close', terminal: at(12) })), owed(does(WAITS, { kind: 'close', terminal: at(12) })), owed(later(does(left, { kind: 'bring-back', terminal: at(12) })))]).toStrictEqual([[], ['12: stopped'], ['12: stopped'], []]);
  });

  it('is not somebody who asks the person, was stopped by them, or has a command running. A note of theirs says nothing about it', () => {
    const background: News = { kind: 'state', state: { kind: 'background' } };
    expect([...[over('question'), over('stopped')].map((how) => numbers(hears(WAITS, 12, ...WORKS, how))), numbers(hears(WAITS, 12, ...WORKS, background, over('words')))]).toStrictEqual([[], [], []]);
    expect(numbers(hears(does(WAITS, { kind: 'note', terminal: at(12), note: 'look later' }), 12, ...WORKS, over('words')))).toStrictEqual([12]);
    expect(numbers(hears(does(WAITS, ...answer('passed')), 12, ...WORKS, over('words')))).toStrictEqual([]);
  });

  it('is not somebody the person has just said something to: it only looks so until it has begun with that', () => {
    const asked = hears(WAITS, 12, ...WORKS, over('question'));
    const replied = hears(asked, 12, { kind: 'answered' });
    const begun = hears(WAITS, 12, { kind: 'state', state: { kind: 'working' } }, { kind: 'line', isBegun: true }, { kind: 'state', state: { kind: 'idle' } }, over('words'));
    expect([numbers(asked), numbers(replied), numbers(begun)]).toStrictEqual([[], [], []]);
    // At Enter the line is empty before the agent shows that it works. That is over before the seconds are.
    const sent = hears(begun, 12, { kind: 'line', isBegun: false });
    expect([numbers(sent), numbers(hears(sent, 12, { kind: 'state', state: { kind: 'working' } }))]).toStrictEqual([[12], []]);
    expect(owed(hears(sent, 12, { kind: 'state', state: { kind: 'working' } }, { kind: 'in-vain' }))).toStrictEqual([]);
  });

  it('before this program was started is no news, whatever becomes of it now. Its answer still is', () => {
    const morning = { ...WAITS, terminals: WAITS.terminals.map((one) => (one.address.number === 12 ? { ...one, isDone: true, saidStop: true, state: { kind: 'starting' } as const } : one)) };
    const begun = hears(morning, 12, { kind: 'state', state: { kind: 'idle' } });
    expect([owed(later(begun)), owed(later(hears(begun, 12, ...WORKS, over('words')))), owed(does(begun, { kind: 'close', terminal: at(12) })), owed(does(begun, ...answer('failed')))]).toStrictEqual([[], [], [], ['12: failed']]);
  });
});

describe('one in the middle, who waits itself', () => {
  /** The first waits for number 12, and that one, at rest, for number 13. */
  const byAgent = (opener: number): Partial<Terminal> => ({ group: 1, origin: { by: 'agent', number: opener, name: `task ${opener}` }, expects: ['passed', 'failed'] });
  const CHAIN: Desk = { ...WAITS, terminals: [terminal(1, { group: 1 }), terminal(12, { ...byAgent(1), isDone: true }), terminal(13, { ...byAgent(12), state: { kind: 'working' }, isInTurn: true, isDone: false })] };
  const news = (desk: Desk): unknown => [owed(desk), (of(desk, 12)?.owed ?? []).map((one) => `${one.from}: ${one.answer ?? 'stopped'}`)];
  const REST: News = { kind: 'state', state: { kind: 'idle' } };
  const goesOn: readonly News[] = [...WORKS, over('words')];
  const heard = (desk: Desk, from: number): Extract<News, { kind: 'told' }> => ({ kind: 'told', what: { news: of(desk, 12)?.owed?.find((one) => one.from === from) ?? null, mail: [] } });
  const sentTo = (desk: Desk, from: number): Desk => hears(desk, 12, { ...heard(desk, from), isSent: true });

  it('has not stopped when it hears what it has waited for: it begins to work at that. When it has done so without an answer, it has', () => {
    const told = sentTo(hears(does(CHAIN, ...answer('failed', 13)), 13, REST, over('words')), 13);
    expect([news(later(told)), news(later(hears(told, 12, ...goesOn)))]).toStrictEqual([[[], []], [['12: stopped'], []]]);
  });

  it('has not stopped either when the last one stops without an answer, or was closed: it is told that first', () => {
    const stopped = hears(CHAIN, 13, REST, over('words'));
    expect([numbers(stopped), news(later(stopped))]).toStrictEqual([[13], [[], ['13: stopped']]]);
    const left = does(CHAIN, { kind: 'let-go', terminal: at(13) });
    expect([news(later(left)), news(does(left, { kind: 'close', terminal: at(13) }))]).toStrictEqual([[[], []], [[], ['13: stopped']]]);
  });

  it('has stopped although the last one has crashed, or the person has noted something on it: that keeps nobody at work', () => {
    const crashed = later(hears(CHAIN, 13, ENDS));
    const noted = does(hears(does(CHAIN, ...answer('passed', 13)), 13, REST, over('words')), { kind: 'note', terminal: at(13), note: 'look later' });
    expect([crashed, noted].map((desk) => news(later(hears(sentTo(desk, 13), 12, ...goesOn))))).toStrictEqual([[['12: stopped'], []], [['12: stopped'], []]]);
  });

  it('has stopped when its service has refused and the last one only waits for a reply of it: nothing comes from there', () => {
    const asked = hears(does(CHAIN, { kind: 'write', terminal: at(13), to: null, text: 'Which base?' }, { kind: 'agent', terminal: at(13) }), 13, REST, over('words'));
    const read = does(sentTo(asked, 13), { kind: 'read', terminal: at(12) }, { kind: 'agent', terminal: at(12) });
    const ends = (more: Partial<Extract<News, { kind: 'turn-over' }>>): Desk => later(hears(read, 12, { kind: 'state', state: { kind: 'working' } }, REST, { kind: 'turn-over', how: 'silent', at: 9, ...more }));
    expect([news(ends({ isRefused: true })), news(ends({ how: 'question' }))]).toStrictEqual([[['12: stopped'], []], [[], []]]);
  });

  it('hears once that the last one was closed: whoever was told that at once is not told again when it cannot come back any more', () => {
    const left = hears(does(CHAIN, { kind: 'let-go', terminal: at(13) }), 12, { kind: 'heard', from: 13 });
    expect(news(later(does(left, { kind: 'close', terminal: at(13) })))).toStrictEqual([['12: stopped'], []]);
    // It comes back, and what it answers then is news.
    expect(news(does(does(left, { kind: 'bring-back', terminal: at(13) }), ...answer('passed', 13)))).toStrictEqual([[], ['13: passed']]);
  });

  it('waits for the next news when the person has taken the first one out of its line themselves: no turn has begun with that', () => {
    const two = { ...CHAIN, terminals: CHAIN.terminals.map((one) => (one.address.number === 12 ? { ...one, owed: [{ from: 13, answer: 'failed' }, { from: 14, answer: null }] } : one)) };
    expect([of(hears(two, 12, heard(two, 13)), 12)?.isDone, of(sentTo(two, 13), 12)?.isDone]).toStrictEqual([true, false]);
  });
});

describe('nobody waits for an answer any more', () => {
  const waits = (desk: Desk): unknown => of(desk, 12)?.expects;

  it('when the one who has opened the terminal is closed for good, or one of the two has gone to another conversation. What was to be told is forgotten then', () => {
    const left = does(WAITS, { kind: 'let-go', terminal: at(1) });
    expect([waits(left), waits(does(left, { kind: 'close', terminal: at(1) })), waits(does(WAITS, { kind: 'close', terminal: at(1) })), waits(hears(WAITS, 1, chooses('new'))), waits(hears(WAITS, 12, chooses('new')))]).toStrictEqual([['passed', 'failed'], null, null, null, null]);
    const told = does(WAITS, ...answer('failed'));
    expect([owed(hears(told, 1, chooses('new'))), owed(hears(told, 12, chooses('new')))]).toStrictEqual([[], ['12: failed']]);
  });

  it('when one of them begins afresh. The new one may do so as long as it has not taken its first words', () => {
    const stopped = (number: number, more: Partial<Terminal> = {}): Desk => ({ ...WAITS, terminals: WAITS.terminals.map((one) => (one.address.number === number ? { ...one, ...more, state: { kind: 'stopped', code: 0, why: null } } : one)) });
    const again = (desk: Desk, number: number, fresh: boolean): unknown => waits(does(desk, { kind: 'restart', terminal: at(number), fresh }));
    expect([again(stopped(1), 1, true), again(stopped(1), 1, false), again(stopped(12), 12, true), again(stopped(12), 12, false), again(stopped(12, { firstWords: 'go' }), 12, true)]).toStrictEqual([null, ['passed', 'failed'], null, ['passed', 'failed'], ['passed', 'failed']]);
  });
});
