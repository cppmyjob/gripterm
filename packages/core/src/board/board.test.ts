import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { type News, learn } from '../desk/learn';
import { type Outcome, obey } from '../desk/obey';
import type { Terminal } from '../terminal/terminal';
import { type Lane, type Spot, laneOf } from './board';
import { boardOf, inOrder, withBoard, withLanes } from './cards';

const HERE: Author = { kind: 'person', at: 'here' };
const RULE: Author = { kind: 'rule', name: 'its work is done' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const SHOP = laneOf('shop', '{"stages":["Plan","Code","Review","PR"]}', undefined);
const spot = (stage: string, workflow = 'shop'): Spot => ({ workflow, stage });
const terminal = (number: number, stage: string | null = null, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, ...(stage === null ? {} : { stands: { at: spot(stage) } }), ...over });
const deskOf = (...terminals: readonly Terminal[]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals }, { lanes: [SHOP] });
const command = (desk: Desk, deed: Deed, by: Author = HERE): Outcome => obey(desk, { by, deed }, { now: 5000, agents: ['first'] });
function done(desk: Desk, deed: Deed, by: Author = HERE): Extract<Outcome, { kind: 'done' }> {
  const outcome = command(desk, deed, by);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome;
}
const does = (desk: Desk, ...deeds: readonly Deed[]): Desk => deeds.reduce((now, deed) => done(now, deed).desk, desk);
const why = (outcome: Outcome): string | null => (outcome.kind === 'refused' ? outcome.why : null);
const puts = (number: number, stage: string | null, before?: number | null): Deed => ({ kind: 'place', terminal: at(number), at: stage === null ? null : spot(stage), ...(before === undefined ? {} : { before: before === null ? null : at(before) }) });
const letsGo = (number: number): Deed => ({ kind: 'let-go', terminal: at(number) });
const UNDO: Deed = { kind: 'undo' };
/** Every card in its order: its number, a * when its terminal is closed, and its stage. */
const cards = (desk: Desk): string => inOrder(desk).map((number) => {
  const closed = boardOf(desk).closed.find(({ address }) => address.number === number);
  const stage = (closed ?? desk.terminals.find(({ address }) => address.number === number))?.stands?.at?.stage ?? '-';
  return `${number}${closed === undefined ? '' : '*'} ${stage}`;
}).join(', ');

describe('a card', () => {
  it('goes to a stage and into no workflow, and nobody is told or started', () => {
    const outcome = done(deskOf(terminal(1), terminal(2, 'plan')), puts(1, 'CODE'));
    expect([cards(outcome.desk), outcome.effects, cards(does(outcome.desk, puts(2, null)))]).toStrictEqual(['1 code, 2 plan', [], '1 code, 2 -']);
    // Somebody has changed the size of its letters in the file meanwhile, and that is the same place.
    const large = deskOf(terminal(1, 'PLAN'));
    expect(does(large, puts(1, 'plan'))).toBe(large);
  });

  it('stands before another one, or at the end, and a new one behind all others', () => {
    const three = deskOf(terminal(1, 'plan'), terminal(2, 'plan'), terminal(3, 'plan'));
    const moved = does(three, puts(3, 'plan', 1), puts(1, 'code', null));
    expect(cards(moved)).toBe('3 plan, 2 plan, 1 code');
    expect(cards({ ...moved, terminals: [terminal(7), ...moved.terminals] })).toBe('3 plan, 2 plan, 1 code, 7 -');
    // The list of terminals knows nothing of that.
    expect(moved.terminals.map(({ address }) => address.number)).toStrictEqual([1, 2, 3]);
    // The one it was to stand before has gone.
    expect(cards(does(three, puts(1, 'code', 9)))).toBe('2 plan, 3 plan, 1 code');
  });

  it('stays where it is when it is dropped before itself', () => {
    const three = deskOf(terminal(1, 'plan'), terminal(2, 'plan'), terminal(3, 'plan'));
    expect(does(three, puts(1, 'plan', 1))).toBe(three);
    expect(cards(does(three, puts(2, 'code', 2)))).toBe('1 plan, 2 code, 3 plan');
  });

  it('of another machine is not here, whatever its number is', () => {
    const desk = does(deskOf(terminal(1, 'plan')), letsGo(1));
    const office = { machine: 'office', number: 1 };
    expect([{ kind: 'place', terminal: office, at: spot('code') } as Deed, { kind: 'take-off', terminal: office } as Deed].map((deed) => why(command(desk, deed)))).toStrictEqual(['This terminal is not here any more.', 'This terminal is not here any more.']);
  });

  it('does not go to a stage that is not there, and one that is not there does not go anywhere', () => {
    const desk = deskOf(terminal(1, 'plan'));
    expect([puts(1, 'test'), { ...puts(1, 'plan'), at: spot('plan', 'blog') } as Deed, puts(5, 'plan'), { kind: 'take-off', terminal: at(5) } as Deed].map((deed) => why(command(desk, deed)))).toStrictEqual([
      'This stage is not there any more.', 'This stage is not there any more.', 'This terminal is not here any more.', 'This terminal is not here any more.',
    ]);
  });

  it('is not for an agent to move', () => {
    expect(why(command(deskOf(terminal(1)), puts(1, 'plan'), { kind: 'agent', terminal: at(1) }))).toMatch(/^An agent can open a terminal/u);
  });
});

describe('a terminal that is closed', () => {
  it('leaves its card where it was, with everything it takes to go on', () => {
    const works = { model: null, effort: 'high', at: 1 };
    const written = { name: 'task 1', at: 1, conversation: null, isKnown: true };
    const desk = does(deskOf(terminal(1, 'code', { note: 'ask Ann', works, written }), terminal(2)), letsGo(1));
    expect(boardOf(desk).closed).toStrictEqual([{ address: at(1), name: 'task 1', written, agent: 'first', folder: '/work', conversation: { id: 'c1' }, works, note: 'ask Ann', stands: { at: spot('code') }, closedAt: 5000 }]);
    expect(cards(does(deskOf(terminal(1, 'code')), { kind: 'close', terminal: at(1) }))).toBe('1* code');
  });

  it.each<[string, Desk, readonly number[]]>([
    ['it stood at the last stage: the person says when the work is done, and not the place of the card', deskOf(terminal(1, 'pr')), [1]],
    ['none when it stood at no stage', deskOf(terminal(1)), []],
    ['none when nobody has said a word there', deskOf(terminal(1, 'plan', { isSilent: true })), []],
    ['none when it was opened below another one', deskOf(terminal(2, null, { group: 2 }), terminal(1, 'plan', { group: 2, origin: { by: 'person' } })), []],
    ['none when it was opened by an agent, and stands first now', deskOf(terminal(1, null, { group: 2, origin: { by: 'agent', number: 2, name: 'x' }, stands: { at: spot('plan'), isLent: true } })), []],
    ['none when it stands there only for the one above it, which was closed', deskOf(terminal(1, null, { stands: { at: spot('plan'), isLent: true } })), []],
  ])('leaves its card as long as there is something to go on with: %s', (_what, desk, left) => {
    expect(boardOf(does(desk, letsGo(1))).closed.map(({ address }) => address.number)).toStrictEqual(left);
  });

  it('leaves one when its stage is gone from the file: that says nothing of the work', () => {
    const desk = withBoard(deskOf(terminal(1, 'pr'), terminal(2, 'test')), { lanes: [laneOf('shop', '{"stages":["Plan"]}', undefined)] });
    expect(cards(does(desk, letsGo(1), letsGo(2)))).toBe('1* pr, 2* test');
  });

  it('its card knows what becomes known in the last ten seconds: the whole number of its conversation, and what that is called', () => {
    const closed = does(deskOf(terminal(1, 'plan', { conversation: { id: 'c1' } })), letsGo(1), puts(1, 'code'));
    const heard = ([{ kind: 'conversation', id: 'c1-whole' }, { kind: 'name', name: 'the prices', saidAt: 5500 }] as const).reduce((now, news) => learn(now, at(1), news, 6000), closed);
    expect(boardOf(heard).closed).toMatchObject([{ name: 'the prices', conversation: { id: 'c1-whole' }, stands: { at: spot('code') }, closedAt: 5000 }]);
    // One without a card leaves nothing to know.
    expect(boardOf(learn(does(deskOf(terminal(1)), letsGo(1)), at(1), { kind: 'conversation', id: 'c1-whole' }, 6000)).closed).toStrictEqual([]);
  });

  it('its card knows when the person has put it somewhere since, or has begun or ceased to wait there. That it has another name says nothing of that', () => {
    const waits: Deed = { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false };
    const after = (...deeds: readonly Deed[]): Desk => does(deskOf(terminal(1, 'plan')), letsGo(1), ...deeds);
    const last = (desk: Desk): unknown => boardOf(desk).closed[0]?.lastAt;
    expect([after(), after(puts(1, 'plan')), after(puts(1, 'code')), after(waits), after(waits, { ...waits, isOver: true })].map(last)).toStrictEqual([undefined, undefined, 5000, 5000, 5000]);
    const called: News = { kind: 'name', name: 'the prices', saidAt: 5500 };
    expect([after(), after(puts(1, 'code'))].map((desk) => last(learn(desk, at(1), called, 6000)))).toStrictEqual([undefined, 5000]);
  });

  it('comes back for ten seconds, and stands where its card was put meanwhile', () => {
    const back = done(does(deskOf(terminal(1, 'plan')), letsGo(1), puts(1, 'code')), { kind: 'bring-back', terminal: at(1) });
    expect([cards(back.desk), boardOf(back.desk).closed, back.opened]).toStrictEqual(['1 code', [], at(1)]);
    // Also from the last stage, and that step can be taken back.
    const last = does(deskOf(terminal(1, 'plan')), letsGo(1), puts(1, 'pr'));
    const again = does(last, { kind: 'bring-back', terminal: at(1) });
    expect([cards(last), cards(again), cards(does(again, UNDO))]).toStrictEqual(['1* pr', '1 pr', '1 plan']);
  });

  it('its card can be moved and taken off, and never goes by itself. Into no workflow it does not go', () => {
    const closed = does(deskOf(terminal(1, 'plan'), terminal(2)), letsGo(1));
    expect([puts(1, 'review'), { kind: 'take-off', terminal: at(1) } as Deed, puts(1, 'pr')].map((deed) => cards(does(closed, deed)))).toStrictEqual(['1* review, 2 -', '2 -', '1* pr, 2 -']);
    expect([why(command(closed, puts(1, null))), why(command(closed, { kind: 'take-off', terminal: at(2) }))]).toStrictEqual(['Its terminal is closed. Take the card off the board, or go on with it first.', 'Its terminal is open, so it stays on the board.']);
  });
});

describe('whether somebody has said something in a terminal', () => {
  const opened = (over: Partial<Extract<Deed, { kind: 'open' }>> = {}): Desk => does(deskOf(), { kind: 'open', name: '', agent: 'first', folder: '/work', ...over });
  const hears = (desk: Desk, ...news: readonly News[]): boolean | undefined => news.reduce((now, one) => learn(now, at(10), one, 6000), desk).terminals[0]?.isSilent;

  it('nobody knows it of one that cannot be read, and that is no proof that nobody has', () => {
    expect([hears(opened(), { kind: 'state', state: { kind: 'idle' } }), hears(opened(), { kind: 'state', state: { kind: 'unclear' } }, { kind: 'state', state: { kind: 'idle' } })]).toStrictEqual([true, false]);
  });

  it('nobody has in a new one, until its agent works or goes on with an older conversation', () => {
    const begins: News = { kind: 'conversation', id: 'new' };
    expect([hears(opened()), hears(opened(), begins), hears(opened(), begins, { kind: 'state', state: { kind: 'working' } }), hears(opened(), begins, { kind: 'conversation', id: 'old', isOld: true })]).toStrictEqual([true, true, false, false]);
  });

  it('somebody has in one that goes on with a conversation, and that holds when a new one is begun there', () => {
    const old = opened({ conversation: { id: 'old', called: 'x' } });
    expect([hears(old), hears(opened(), { kind: 'state', state: { kind: 'working' } }, { kind: 'conversation', id: 'a' }, { kind: 'conversation', id: 'b', byThePerson: true })]).toStrictEqual([undefined, false]);
  });
});

describe('taking back', () => {
  it('the last step comes first, each as it was, also the order', () => {
    const start = deskOf(terminal(1, 'plan'), terminal(2, 'plan'), terminal(3, 'plan'));
    const steps = [puts(3, 'plan', 1), puts(1, 'code'), letsGo(1), puts(1, 'review'), letsGo(2)].reduce<readonly Desk[]>((all, deed) => [...all, does(all.at(-1) ?? start, deed)], [start]);
    const back = steps.slice(1).reduce<readonly Desk[]>((all) => [...all, does(all.at(-1) ?? start, UNDO)], [steps.at(-1) ?? start]);
    expect(steps.map(cards)).toStrictEqual(['1 plan, 2 plan, 3 plan', '3 plan, 1 plan, 2 plan', '3 plan, 1 code, 2 plan', '3 plan, 1* code, 2 plan', '3 plan, 1* review, 2 plan', '3 plan, 1* review, 2* plan']);
    expect(back.map(cards)).toStrictEqual(steps.map(cards).toReversed());
    expect(done(back.at(-1) ?? start, UNDO)).toMatchObject({ effects: [], opened: null });
  });

  it('a card that was taken off, or has gone at the last stage, is there again', () => {
    const closed = does(deskOf(terminal(1, 'plan'), terminal(2, 'code')), letsGo(1));
    expect([{ kind: 'take-off', terminal: at(1) } as Deed, puts(1, 'pr')].map((deed) => cards(does(closed, deed, UNDO)))).toStrictEqual([cards(closed), cards(closed)]);
  });

  it('a terminal that is gone for good does not come back: that is said, and the next press takes the step before', () => {
    const moved = does(deskOf(terminal(1, 'plan'), terminal(2)), puts(1, 'code'), { kind: 'close', terminal: at(1) }, { kind: 'close', terminal: at(2) });
    const [first, second] = [done(moved, UNDO), done(done(moved, UNDO).desk, UNDO)];
    expect([first.but, second.but, cards(does(second.desk, UNDO))]).toStrictEqual(['"task 2" is closed for good. Its conversation is among those of "New terminal".', '"task 1" is closed for good. Press its card to go on with the same conversation.', '1* plan']);
  });

  it('what somebody else has done since stays as it is, and that is said', () => {
    const moved = does(deskOf(terminal(1, 'plan')), puts(1, 'code'));
    const since: Desk = { ...moved, terminals: moved.terminals.map((one) => ({ ...one, stands: { at: spot('review') } })) };
    const away = does(deskOf(terminal(1, 'plan', { isSilent: true })), puts(1, 'code'), { kind: 'close', terminal: at(1) });
    expect([done(since, UNDO), done(since, UNDO).desk.board?.steps, done(does(away, UNDO), UNDO).but]).toMatchObject([{ but: '"task 1" has moved since, so it stays where it is.', desk: { terminals: [{ stands: { at: spot('review') } }] } }, [], '"task 1" is closed for good, so that stays as it is.']);
  });

  it('the card of a closed terminal does not go into no workflow by that: it could not stay there', () => {
    const moved = does(deskOf(terminal(1), terminal(2)), puts(1, 'code'), { kind: 'close', terminal: at(1) }, UNDO);
    expect([done(moved, UNDO).but, cards(done(moved, UNDO).desk)]).toStrictEqual(['"task 1" is closed, so its card stays where it is.', '1* code, 2 -']);
    // At the last stage it stays like at any other, so it goes back there.
    const last = does(deskOf(terminal(1, 'pr')), puts(1, 'code'), { kind: 'close', terminal: at(1) }, UNDO);
    expect([done(last, UNDO).but, cards(done(last, UNDO).desk)]).toStrictEqual([undefined, '1* pr']);
  });

  it('what closes by itself is no step of the person, and neither is what has come back already', () => {
    const desk = does(deskOf(terminal(1, 'plan'), terminal(2)), puts(1, 'code'), letsGo(2), { kind: 'bring-back', terminal: at(2) });
    expect([boardOf(desk).steps.length, boardOf(done(desk, letsGo(2), RULE).desk).steps.length, cards(does(desk, UNDO))]).toStrictEqual([1, 1, '1 plan, 2 -']);
    // Whoever looks at the board is to know whose deed that was: only their own have the key.
    expect([done(desk, letsGo(2), RULE), done(desk, letsGo(2))].map((outcome) => outcome.desk.leaving?.[0]?.byItself)).toStrictEqual([true, undefined]);
  });

  it('the last twenty steps are known, and a press that changes nothing is none', () => {
    const desk = does(deskOf(terminal(1)), ...Array.from({ length: 30 }, (_, step) => puts(1, step % 2 === 0 ? 'plan' : 'code')), puts(1, 'code'), puts(1, 'code', null));
    expect(boardOf(desk).steps.length).toBe(20);
  });
});

describe('a file of a workflow that changes', () => {
  it('is another desk only when something is new in it', () => {
    const desk = deskOf(terminal(1));
    const without: Desk = { machine: desk.machine, nextNumber: 1, terminals: [] };
    expect([withLanes(desk, boardOf(desk).lanes) === desk, withLanes(without, []) === without, boardOf(withLanes(desk, [])).lanes]).toStrictEqual([true, true, []]);
  });

  it('nobody can read: its lane stays as it was before, and says why', () => {
    const broken = laneOf('shop', '{\n"stages": ["Plan",]\n}', SHOP);
    expect(broken).toStrictEqual({ id: 'shop', workflow: SHOP.workflow, wrong: { why: 'There is a comma too many before the bracket.', line: 2 } });
    expect(laneOf('shop', '{', undefined)).toMatchObject({ workflow: null, wrong: { line: 1 } });
    const lanes = (lane: Lane): Desk => withBoard(deskOf(terminal(1, 'plan')), { lanes: [lane] });
    expect([cards(does(lanes(broken), puts(1, 'code'))), why(command(lanes(laneOf('shop', '{', undefined)), puts(1, 'code')))]).toStrictEqual(['1 code', 'This stage is not there any more.']);
  });
});
