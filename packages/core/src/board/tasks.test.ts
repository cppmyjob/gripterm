import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { learn } from '../desk/learn';
import { type Outcome, obey } from '../desk/obey';
import type { Now } from '../desk/outcome';
import type { Terminal } from '../terminal/terminal';
import { type ClosedCard, type Spot, laneOf } from './board';
import { boardOf, inOrder, withBoard } from './cards';
import { firstWordsOf } from './tasks';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const SHOP = laneOf('shop', '{"people":["PM"],"stages":[{"name":"Plan","say":"/propose {name}"},"Code",{"name":"Review","say":"/review"}]}', undefined);
const spot = (stage: string): Spot => ({ workflow: 'shop', stage });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, stands: { at: spot('code') }, ...over });
const DESK: Desk = withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals: [terminal(1)] }, { lanes: [SHOP] });
const command = (desk: Desk, deed: Deed, over: Partial<Now> = {}, by: Author = HERE): Outcome => obey(desk, { by, deed }, { now: 5000, agents: ['first', 'second'], ...over });
function done(desk: Desk, deed: Deed, over: Partial<Now> = {}): Extract<Outcome, { kind: 'done' }> { const outcome = command(desk, deed, over); if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome; }
const does = (desk: Desk, ...deeds: readonly Deed[]): Desk => deeds.reduce((now, deed) => done(now, deed).desk, desk);
const why = (desk: Desk, deed: Deed, by: Author = HERE): string | null => { const outcome = command(desk, deed, {}, by); return outcome.kind === 'refused' ? outcome.why : null; };
const MODEL = { id: 'big', full: 'maker-big-5', title: 'Big' };
const PUT = { kind: 'put-down', name: 'SHOP-120 two coupons', agent: 'second', folder: '/shop', works: { model: MODEL, effort: 'high' }, at: spot('plan') } as const;
const START: Deed = { kind: 'go-on', terminal: at(10), fresh: false };
const OPEN = { kind: 'open', name: 'SHOP-120', agent: 'first', folder: '/work' } as const;
const UNDO: Deed = { kind: 'undo' };
const puts = (stage: string | null, over: object = {}): Deed => ({ kind: 'place', terminal: at(10), at: stage === null ? null : spot(stage), ...over });
const card = (desk: Desk, number = 10): ClosedCard | undefined => boardOf(desk).closed.find(({ address }) => address.number === number);

describe('a piece of work for later', () => {
  it('lies on the board at its stage, with everything a terminal needs. No terminal is opened, and the next one has another number', () => {
    const { desk, effects, opened } = done(DESK, PUT);
    expect([effects, opened, desk.terminals.length, desk.nextNumber]).toStrictEqual([[], null, 1, 11]);
    expect(card(desk)).toStrictEqual({ address: at(10), name: 'SHOP-120 two coupons', agent: 'second', folder: '/shop', conversation: null, works: { model: MODEL, effort: 'high', at: 5000 }, stands: { at: spot('plan') }, closedAt: 5000, later: {} });
    expect(does(desk, UNDO)).toMatchObject({ nextNumber: 11, board: { closed: [], steps: [] } });
  });

  it('says to its agent what the stage has for it, wherever it stands by then, or the own words of the person', () => {
    const words = (desk: Desk): string => { const one = card(desk); return one === undefined ? 'gone' : firstWordsOf(desk, one); };
    const [asTheStage, own, silent] = [{}, { words: '  look at it first ' }, { words: '' }].map((over) => does(DESK, { ...PUT, ...over }));
    expect([asTheStage, own, silent].map((desk = DESK) => [words(desk), words(does(desk, puts('review'))), words(does(desk, puts('code'))), words(does(desk, puts(null)))])).toStrictEqual([
      ['/propose SHOP-120 two coupons', '/review', '', ''], ['look at it first', 'look at it first', 'look at it first', 'look at it first'], ['', '', '', ''],
    ]);
  });

  it('needs a name, and nothing that could not be opened one day. Only the person puts it there', () => {
    const agent: Author = { kind: 'agent', terminal: at(1) };
    expect([why(DESK, { ...PUT, name: ' ' }), why(DESK, { ...PUT, agent: 'third' }), why(DESK, { ...PUT, works: { model: null, effort: '--all' } }), why(DESK, { ...PUT, at: spot('gone') }), why(DESK, { ...PUT, words: 'x'.repeat(9000) })]).toStrictEqual([
      'Give it a name first.', 'This program does not know the agent "third".', 'This is no name of a model or an effort.', 'This stage is not there any more.', 'At most 8000 signs can go at once. Write the rest into a file and name that file here.',
    ]);
    expect([why(DESK, PUT, { kind: 'person', at: 'away' }), why(DESK, PUT, agent)]).toStrictEqual(['Only a person at this computer can start this.', expect.stringContaining('Everything else is for the person.')]);
    expect(card(does(DESK, { ...PUT, at: undefined }))?.stands).toStrictEqual({ at: null });
  });

  it('is written anew where it lies, and waits for the same ones. That can be taken back', () => {
    const waits = does(DESK, PUT, { kind: 'wait-for', terminal: at(10), who: 'PM', isOver: false });
    const anew = does(waits, { ...PUT, name: 'two coupons', agent: 'first', works: undefined, words: 'think', card: at(10) });
    expect([boardOf(anew).closed.length, card(anew)]).toMatchObject([1, { address: at(10), name: 'two coupons', agent: 'first', stands: { at: spot('plan'), awaits: [{ who: 'PM' }] }, closedAt: 5000, later: { words: 'think' } }]);
    expect([card(anew)?.works, card(does(anew, UNDO)), anew.nextNumber]).toStrictEqual([undefined, card(waits), 11]);
    expect(why(does(waits, { kind: 'take-off', terminal: at(10) }), { ...PUT, card: at(10) })).toBe('This card is not there any more: somebody has begun with it, or has taken it off the board.');
  });

  it('is moved like any other, also into no workflow. It is not done, and off the board it is when the person takes it off. Its workflow leaves it there', () => {
    const desk = does(DESK, PUT);
    expect([card(does(desk, puts('review', { who: 'PM' })))?.stands, card(does(desk, puts(null)))?.stands]).toMatchObject([{ at: spot('review'), awaits: [{ who: 'PM' }] }, { at: null }]);
    // Nobody works on it, so no time is counted.
    expect(card(does(desk, puts('review')))?.stands.trail).toBeUndefined();
    expect([why(desk, { kind: 'is-done', terminal: at(10) }), card(does(desk, { kind: 'take-off', terminal: at(10) })), card(does(desk, { kind: 'take-off', terminal: at(10) }, UNDO))]).toStrictEqual(['Nobody has begun with it yet. Take it off the board when there is nothing to do.', undefined, card(desk)]);
    const without = does(desk, { kind: 'take-workflow-off', workflow: 'shop' });
    expect([card(without)?.stands, card(does(without, UNDO))?.stands]).toStrictEqual([{ at: null }, { at: spot('plan') }]);
  });
});

describe('the beginning of it', () => {
  it('opens a terminal with all that was written, which has the card from now on. Its time begins then', () => {
    const before = does(DESK, PUT, { ...PUT, name: 'another' }, puts('plan', { who: 'PM' }));
    const { desk, effects, opened } = done(before, START, { now: 9000 });
    expect([opened, effects, card(desk), inOrder(desk)]).toStrictEqual([at(12), [{ kind: 'start', terminal: at(12) }], undefined, [1, 12, 11]]);
    expect(desk.terminals.at(-1)).toMatchObject({ address: at(12), name: 'SHOP-120 two coupons', agent: 'second', folder: '/shop', conversation: null, firstWords: '/propose SHOP-120 two coupons', works: { model: MODEL, effort: 'high', at: 9000 }, stands: { at: spot('plan'), awaits: [{ who: 'PM' }], trail: { since: 9000 } }, wasTask: true });
    // That it was put down is no step any more, and the other one is.
    expect(boardOf(desk).steps.map((step) => (step.kind === 'put-down' ? step.after.name : step.kind))).toStrictEqual(['another', 'card']);
  });

  it('needs its agent, and the card waits on when that is gone', () => {
    const desk = does(DESK, PUT);
    expect([command(desk, START, { agents: ['first'] }), why(desk, { ...START, terminal: at(7) })]).toStrictEqual([{ kind: 'refused', why: 'This program does not know the agent "second".' }, 'This terminal is not here any more.']);
  });

  it('may be in the form, at another stage or at none, and with other words', () => {
    const desk = does(DESK, PUT, puts('plan', { who: 'PM' }));
    const begins = (over: object): unknown => { const { terminals, board } = does(desk, { ...OPEN, card: at(10), ...over }); return [terminals.at(-1)?.stands, terminals.at(-1)?.firstWords, board?.closed.length]; };
    const WAITS = { awaits: [{ who: 'PM', since: 5000 }], passedAt: 5000 };
    expect([begins({ at: spot('plan'), words: 'look' }), begins({ at: spot('review') }), begins({})]).toStrictEqual([
      [{ at: spot('plan'), ...WAITS, trail: { since: 5000 } }, 'look', 0], [{ at: spot('review'), ...WAITS, offers: true, trail: { since: 5000 } }, undefined, 0], [{ at: null, ...WAITS }, undefined, 0],
    ]);
    // A conversation that is open already is where the person is led to, and the card waits on. One that is gone opens like any other.
    const there = done(desk, { ...OPEN, conversation: { id: 'c1', called: 'x' }, card: at(10) });
    expect([there.opened, card(there.desk) !== undefined, done(desk, { ...OPEN, card: at(7) }).desk.terminals.at(-1)?.wasTask]).toStrictEqual([at(1), true, undefined]);
  });

  it('leaves its card on the board when it is closed, also without a word and at no stage', () => {
    const begun = does(DESK, { ...PUT, at: undefined, words: '' }, START);
    const closed = does(begun, { kind: 'close', terminal: at(11) });
    expect([begun.terminals.at(-1)?.isSilent, card(closed, 11)]).toMatchObject([true, { name: 'SHOP-120 two coupons', stands: { at: null } }]);
    expect(card(closed, 11)?.later).toBeUndefined();
    const said = learn(begun, at(11), { kind: 'answered' }, 6000);
    expect(card(does(said, { kind: 'close', terminal: at(11) }), 11)).toBeDefined();
    // One that was no such piece of work leaves none there.
    expect(boardOf(does(DESK, OPEN, { kind: 'close', terminal: at(10) })).closed).toStrictEqual([]);
  });

  it('lies there for later again when its terminal is closed before the agent has taken its words. Nothing of them is lost, and it can begin once more', () => {
    const [words, close]: readonly [string, Deed] = ['Write the coupon field.\nThe price comes from the server.', { kind: 'close', terminal: at(11) }];
    const asks = learn(does(DESK, { ...PUT, words }, START), at(11), { kind: 'state', state: { kind: 'waiting', about: null } }, 6000);
    const again = does(asks, close);
    expect(card(again, 11)).toMatchObject({ later: { words }, conversation: null, stands: { at: spot('plan') } });
    expect([card(again, 11)?.stands.trail, does(again, { ...START, terminal: at(11) }).terminals.at(-1)?.firstWords]).toStrictEqual([undefined, words]);
    // Also when there was no program for it. What its stage has for it is said anew then, as it is written there by that time.
    const ended = learn(does(DESK, PUT, START), at(11), { kind: 'ended', code: null, why: 'There is no folder "/shop".' }, 6000);
    expect(card(does(ended, close), 11)?.later).toStrictEqual({});
    // Once it has them they are in its conversation.
    expect(card(does(learn(asks, at(11), { kind: 'words-taken' }, 6000), close), 11)?.later).toBeUndefined();
    // One that was no such piece of work leaves no card, whatever it was to begin with.
    expect(boardOf(does(DESK, { ...OPEN, words: 'look' }, { kind: 'close', terminal: at(10) })).closed).toStrictEqual([]);
  });
});
