import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { type Outcome, obey } from '../desk/obey';
import type { Now } from '../desk/outcome';
import type { Terminal } from '../terminal/terminal';
import { type Done, type Spot, laneOf } from './board';
import { boardOf, withBoard } from './cards';
import { withDoneBefore } from './done';

const MINUTE = 60_000;
const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const SHOP = laneOf('shop', '{"stages":["Plan","Code",{"name":"Code review"},"PR"]}', undefined);
const spot = (stage: string): Spot => ({ workflow: 'shop', stage });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `SHOP-${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, stands: { at: spot('plan'), trail: { since: 0 } }, ...over });
const deskOf = (...terminals: readonly Terminal[]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals }, { lanes: [SHOP] });
const command = (desk: Desk, deed: Deed, now: number, over: Partial<Now> = {}, by: Author = HERE): Outcome => obey(desk, { by, deed }, { now, agents: ['first'], ...over });
/** One deed a minute after the other. */
const does = (desk: Desk, ...deeds: readonly (Deed | number)[]): Desk => deeds.reduce<{ desk: Desk; now: number }>(({ desk: before, now }, deed) => {
  if (typeof deed === 'number') return { desk: before, now: now + deed };
  const outcome = command(before, deed, now);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return { desk: outcome.desk, now: now + MINUTE };
}, { desk, now: MINUTE }).desk;
const puts = (stage: string, number = 1): Deed => ({ kind: 'place', terminal: at(number), at: spot(stage) });
const about = (kind: 'bring-back' | 'close' | 'drop-done' | 'is-done' | 'let-go' | 'open-again' | 'take-off', number = 1): Deed => ({ kind, terminal: at(number) });
const UNDO: Deed = { kind: 'undo' };
const listed = (desk: Desk): readonly number[] => boardOf(desk).done.map(({ card }) => card.address.number);
const closed = (desk: Desk): readonly number[] => boardOf(desk).closed.map(({ address }) => address.number);

describe('a piece of work that the person calls done', () => {
  it('goes from the board into the list, with the stages as they are called now and how long it was at each', () => {
    // A minute at the plan, two at the code, one more at the plan, two at the code again, and then an hour until somebody has looked at it.
    const desk = does(deskOf(terminal(1)), puts('code'), MINUTE, puts('plan'), puts('code'), MINUTE, about('close'), 60 * MINUTE, about('is-done'));
    expect([closed(desk), boardOf(desk).done]).toMatchObject([[], [{ card: { address: at(1), name: 'SHOP-1', conversation: { id: 'c1' }, stands: { at: spot('code') } }, at: 67 * MINUTE, stages: [{ name: 'Plan', ms: 2 * MINUTE, times: 2 }, { name: 'Code', ms: 4 * MINUTE, times: 2 }] }]]);
    expect(boardOf(desk).done[0]?.stages[0]).toStrictEqual({ name: 'Plan', ms: 2 * MINUTE, times: 2 });
  });

  it('was under way until the last thing that was done with its card after that. A stage where it was only put for it is not among them, and a stage that is gone has its old name', () => {
    const desk = does(deskOf(terminal(1, { stands: { at: spot('code review'), trail: { since: 0, past: [{ stage: 'gone', ms: 7 * MINUTE, times: 1 }] } } })), about('close'), 9 * MINUTE, puts('pr'), 30 * MINUTE, about('is-done'));
    expect(boardOf(desk).done[0]?.stages).toStrictEqual([{ name: 'gone', ms: 7 * MINUTE, times: 1 }, { name: 'Code review', ms: 11 * MINUTE, times: 1 }]);
  });

  it('is a closed one at a stage. What is open is closed first, and one in no workflow has no list', () => {
    const desk = does(deskOf(terminal(1), terminal(2, { stands: { at: null, awaits: [{ who: 'PM', since: 5 }] } })), about('close', 2));
    const why = (number: number): string => { const outcome = command(desk, about('is-done', number), 5); return outcome.kind === 'refused' ? outcome.why : ''; };
    expect([why(1), why(2), why(7)]).toStrictEqual(['Its terminal is open. Close it first.', 'It stands at no stage, so there is no list it could go to. Take it off the board.', 'This terminal is not here any more.']);
  });

  it('is back on the board when that is taken back, and out of the list. So is one whose terminal was only just closed and comes back', () => {
    const done = does(deskOf(terminal(1), terminal(2)), about('close'), about('is-done'));
    expect([listed(done), closed(done)]).toStrictEqual([[1], []]);
    expect([listed(does(done, UNDO)), closed(does(done, UNDO))]).toStrictEqual([[], [1]]);
    const leaving = does(deskOf(terminal(1)), about('let-go'), about('is-done'));
    expect([listed(leaving), listed(does(leaving, about('bring-back')))]).toStrictEqual([[1], []]);
  });

  it('is not what was only taken off the board', () => {
    const [off, done] = (['take-off', 'is-done'] as const).map((kind) => does(deskOf(terminal(1)), about('close'), about(kind)));
    expect([off, done].map((desk) => desk && [closed(desk), listed(desk)])).toStrictEqual([[[], []], [[], [1]]]);
  });
});

describe('what is in the list', () => {
  const DONE = does(deskOf(terminal(1), terminal(2)), puts('pr'), about('close'), about('is-done'));

  it('can be opened again: the card is where it was, and the same conversation goes on in a new terminal. Done once more it is there once', () => {
    const outcome = command(DONE, about('open-again'), 9 * MINUTE);
    if (outcome.kind === 'refused') throw new Error(outcome.why);
    expect([outcome.opened, outcome.effects, listed(outcome.desk), outcome.desk.terminals.at(-1)]).toMatchObject([at(10), [{ kind: 'start', terminal: at(10) }], [], { name: 'SHOP-1', conversation: { id: 'c1' }, stands: { at: spot('pr') } }]);
    expect(listed(does(outcome.desk, about('close', 10), about('is-done', 10)))).toStrictEqual([10]);
    // That it was called done is no step any more, and neither is that it was closed.
    expect([boardOf(DONE), boardOf(outcome.desk)].map(({ steps }) => steps.length)).toStrictEqual([3, 1]);
  });

  it('is on the board again when its agent does not have the conversation any more, and then the person can begin anew there', () => {
    const outcome = command(DONE, about('open-again'), 9 * MINUTE, { isLost: true });
    if (outcome.kind === 'refused') throw new Error(outcome.why);
    expect([outcome.but, listed(outcome.desk), boardOf(outcome.desk).closed]).toMatchObject(['The conversation of "SHOP-1" is not there any more: its agent has thrown it away.', [], [{ address: at(1), isLost: true }]]);
  });

  it('can be taken out of it, and that can be taken back', () => {
    const out = does(DONE, about('drop-done'));
    expect([listed(out), closed(out), listed(does(out, UNDO)), closed(does(out, UNDO, UNDO))]).toStrictEqual([[], [], [1], [1]]);
  });

  it('may be gone by now, and is no matter of an agent', () => {
    const gone = command(DONE, about('open-again', 2), 5);
    const byAgent = (['is-done', 'open-again', 'drop-done'] as const).map((kind) => command(DONE, about(kind), 5, {}, { kind: 'agent', terminal: at(2) }).kind);
    expect([gone, byAgent, command(DONE, about('drop-done', 2), 5)]).toMatchObject([{ kind: 'refused', why: 'It is not in the list any more.' }, ['refused', 'refused', 'refused'], { kind: 'done', desk: DONE }]);
  });

  it('comes from the disk, and whoever is on the board is not done', () => {
    const entry = (number: number): Done => ({ card: { address: at(number), name: `old ${number}`, agent: 'first', folder: '/work', conversation: null, stands: { at: spot('pr') }, closedAt: 5 }, at: 9, stages: [] });
    const all = withDoneBefore(DONE, [entry(7), entry(1), entry(2)]);
    expect([listed(all), boardOf(all).done[1]?.card.name, withDoneBefore(all, [entry(7)])]).toStrictEqual([[7, 1], 'SHOP-1', all]);
    // The list of terminals was lost, and begins anew with the first number. None of these may have to go for one that is opened now.
    const anew = withDoneBefore({ ...deskOf(), nextNumber: 1 }, [entry(7), entry(3)]);
    expect([listed(anew), anew.nextNumber, withDoneBefore(deskOf(), [entry(7)]).nextNumber]).toStrictEqual([[7, 3], 8, 10]);
  });
});
