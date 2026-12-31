import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { toCloseAtOnce } from './ending';
import { closingOf, toClose } from './finished';
import { type News, learn } from './learn';
import { type Outcome, obey } from './obey';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const HERE: Author = { kind: 'person', at: 'here' };
const agentIn = (number: number): Author => ({ kind: 'agent', terminal: at(number) });
const START: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 12, terminals: [1, 2].map((number) => ({ address: at(number), name: `SHOP-10${number}`, agent: 'first-agent', folder: '/shop', state: { kind: 'idle' }, since: 1, conversation: null })) };
const command = (desk: Desk, deed: Deed, by: Author = HERE): Outcome => obey(desk, { by, deed }, { now: 5000, agents: ['first-agent'], guarded: { 'first-agent': new Set() } });
function does(desk: Desk, deed: Deed, by: Author = HERE): Desk {
  const outcome = command(desk, deed, by);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);
const hears = (desk: Desk, number: number, ...news: readonly News[]): Desk => news.reduce((now, one) => learn(now, at(number), one, 6000), desk);
const of = (desk: Desk, number: number): Terminal | undefined => desk.terminals.find(({ address }) => address.number === number);
const ends = (when: 'done' | 'now', other = 12, by = 1): readonly [Deed, Author] => [{ kind: 'end', terminal: at(by), other, when }, agentIn(by)];
const RESTS: readonly News[] = [{ kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'words', at: 7 }];
/** The first has opened number 12 and waits for its answer, and that is at work. */
const WORKS = hears(does(START, { kind: 'open', name: 'the test', agent: 'first-agent', folder: '/tests', words: 'Run the tests', answers: ['passed'] }, agentIn(1)), 12, { kind: 'words-taken' }, { kind: 'state', state: { kind: 'working' } });
const ANSWERED = does(WORKS, { kind: 'answer', terminal: at(12), answer: 'passed' }, agentIn(12));

describe('an agent wants a terminal closed that it has opened', () => {
  it('when the work there is done: with its answer, or at once when there was none and that is known', () => {
    const after = (desk: Desk): readonly [unknown, number] => { const wanted = does(desk, ...ends('done')); return [of(wanted, 12)?.closes, toClose(wanted).length]; };
    const silent = hears(WORKS, 12, ...RESTS);
    // In the second one nobody has said yet that no answer comes.
    expect([WORKS, silent, hears(silent, 12, { kind: 'in-vain' }), hears(ANSWERED, 12, ...RESTS)].map(after)).toStrictEqual([['done', 0], ['done', 0], ['answered', 1], ['answered', 1]]);
    expect(toClose(hears(does(does(WORKS, ...ends('done')), { kind: 'answer', terminal: at(12), answer: 'passed' }, agentIn(12)), 12, ...RESTS))).toStrictEqual([at(12)]);
  });

  it('when the work there comes to an end without an answer later, and that is known then', () => {
    const silent = hears(does(WORKS, ...ends('done')), 12, ...RESTS);
    const [told, heard] = [hears(silent, 12, { kind: 'in-vain' }), hears(silent, 1, { kind: 'heard', from: 12 })];
    expect([silent, told, heard].map((desk) => [of(desk, 12)?.closes, toClose(desk).length])).toStrictEqual([['done', 0], ['answered', 1], ['answered', 1]]);
    // One that was only opened so stays: its answer is still waited for, and the person may want to see why there is none.
    const opened = { ...WORKS, terminals: WORKS.terminals.map((one) => (one.address.number === 12 ? { ...one, closes: 'done' as const } : one)) };
    expect(of(hears(opened, 12, ...RESTS, { kind: 'in-vain' }), 12)?.closes).toBe('done');
  });

  it('at once, and then nothing but the person keeps it', () => {
    const wanted = does(WORKS, ...ends('now'));
    expect([toCloseAtOnce(WORKS), toCloseAtOnce(wanted), closingOf(wanted.terminals, of(wanted, 12) ?? START.terminals[0] as Terminal)]).toStrictEqual([[], [at(12)], 'wanted']);
    const begun = hears(wanted, 12, { kind: 'line', isBegun: true });
    expect([toCloseAtOnce(begun), closingOf(begun.terminals, of(begun, 12) as Terminal)]).toStrictEqual([[], null]);
  });

  it('but not itself, one beside it, the one that has opened it, or one that has gone on to something else', () => {
    const NOT = 'You can close only a terminal you have opened from here, as long as neither of you has gone on to another conversation.';
    const elsewhere = hears(WORKS, 1, { kind: 'conversation', id: 'a' }, { kind: 'conversation', id: 'other', byThePerson: true });
    expect([command(WORKS, ...ends('now', 1)), command(WORKS, ...ends('now', 2)), command(WORKS, ...ends('now', 1, 12)), command(WORKS, ...ends('done', 99)), command(elsewhere, ...ends('done'))].map(why)).toStrictEqual(Array(5).fill(NOT));
    expect(why(command(WORKS, ends('now')[0], HERE))).toContain('Everything else is for the person.');
  });

  it.each(['done', 'now'] as const)('nor where the person has taken part, or where nobody knows whether they have: %s', (when) => {
    const older = { ...WORKS, terminals: WORKS.terminals.map(({ hadPerson: _unknown, ...one }) => one) };
    expect([hears(WORKS, 12, { kind: 'answered' }), older].map((desk) => why(command(desk, ...ends(when))))).toStrictEqual(Array(2).fill('The person has taken part there. Ask them to close it.'));
  });
});

describe('what an agent wants closed at once', () => {
  const closes = (desk: Desk): Extract<Outcome, { kind: 'done' }> => { const outcome = command(does(desk, ...ends('now')), { kind: 'close-wanted', terminal: at(12) }); if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome; };

  it('goes as with the button when it is free: it can be had back, and is the person\'s then', () => {
    const { desk, effects } = closes(hears(ANSWERED, 12, ...RESTS));
    expect([of(desk, 12), desk.leaving?.map(({ terminal, isOver }) => [terminal.address.number, terminal.closedBy, isOver]), effects]).toStrictEqual([undefined, [[12, 'SHOP-101', undefined]], [{ kind: 'close-later', terminal: at(12), afterMs: 10_000 }]]);
    const back = does(desk, { kind: 'bring-back', terminal: at(12) });
    expect([of(back, 12)?.closes, why(command(back, ...ends('now')))]).toStrictEqual([null, 'The person has taken part there. Ask them to close it.']);
  });

  it('is stopped when it is in the middle of something, and does not come back. The list still tells of it for a moment', () => {
    const { desk, effects } = closes(WORKS);
    expect([desk.leaving?.map(({ isOver }) => isOver), effects.map(({ kind }) => kind)]).toStrictEqual([[true], ['stop', 'close-later']]);
    expect(why(command(desk, { kind: 'bring-back', terminal: at(12) }))).toBe('It was at work and was stopped, so it cannot be brought back. Its conversation is among those of "New terminal".');
    expect(does(desk, { kind: 'close', terminal: at(12) }).leaving).toStrictEqual([]);
  });

  it('is waited for no more, and nobody is told that it has stopped without an answer', () => {
    const [stopped, freed] = [closes(WORKS).desk, closes(hears(WORKS, 12, ...RESTS)).desk];
    expect([stopped, freed].map((desk) => of(does(desk, { kind: 'close', terminal: at(12) }), 1)?.owed ?? [])).toStrictEqual([[], []]);
  });
});
