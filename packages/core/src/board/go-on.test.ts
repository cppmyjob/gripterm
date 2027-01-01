import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { learn } from '../desk/learn';
import { type Outcome, obey } from '../desk/obey';
import type { Terminal } from '../terminal/terminal';
import { type Awaited, laneOf } from './board';
import { boardOf, inOrder, withBoard } from './cards';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const SHOP = laneOf('shop', '{"people":["PM"],"stages":["Plan","Code","PR"]}', undefined);
const spot = (stage: string): { workflow: string; stage: string } => ({ workflow: 'shop', stage });
const terminal = (number: number, stage: string | null = null, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, ...(stage === null ? {} : { stands: { at: spot(stage) } }), ...over });
const deskOf = (...terminals: readonly Terminal[]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals }, { lanes: [SHOP] });
const command = (desk: Desk, deed: Deed, { by = HERE, isLost = false, now = 50_000 } = {}): Outcome => obey(desk, { by, deed }, { now, agents: ['first'], isLost });
function done(desk: Desk, deed: Deed, around: Parameters<typeof command>[2] = {}): Extract<Outcome, { kind: 'done' }> {
  const outcome = command(desk, deed, around);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome;
}
const does = (desk: Desk, ...deeds: readonly Deed[]): Desk => deeds.reduce((now, deed) => done(now, deed).desk, desk);
const goOn = (number: number, fresh = false): Deed => ({ kind: 'go-on', terminal: at(number), fresh });
const close = (number: number): Deed => ({ kind: 'close', terminal: at(number) });
const puts = (number: number, stage: string): Deed => ({ kind: 'place', terminal: at(number), at: spot(stage) });
const comesTo = (desk: Desk, number: number, id: string): Desk => learn(desk, at(number), { kind: 'conversation', id, isOld: true, byThePerson: true }, 60_000);
/** Every card in its order: its number, a * when its terminal is closed, and its stage. */
const cards = (desk: Desk): string => inOrder(desk).map((number) => {
  const closed = boardOf(desk).closed.find(({ address }) => address.number === number);
  return `${number}${closed === undefined ? '' : '*'} ${(closed ?? desk.terminals.find(({ address }) => address.number === number))?.stands?.at?.stage ?? '-'}`;
}).join(', ');
const awaits: readonly Awaited[] = [{ who: 'PM', since: 300 }];

describe('a press on the card of a closed terminal', () => {
  const works = { model: { id: 'big', full: 'big-1', title: 'Big' }, effort: 'high', at: 200 };
  const desk = does(deskOf(terminal(1, 'plan'), terminal(2, 'code', { note: 'ask Ann', works, written: { name: 'task 2', at: 5, conversation: 'c2', isKnown: true }, stands: { at: spot('code'), awaits, passedAt: 300 } }), terminal(3, 'plan')), close(2));

  it('goes on with its conversation in a new terminal, which has the name, the model, the note and the place of the old one', () => {
    const { desk: after, effects, opened } = done(desk, goOn(2));
    expect([cards(desk), cards(after), effects, opened]).toStrictEqual(['1 plan, 2* code, 3 plan', '1 plan, 10 code, 3 plan', [{ kind: 'start', terminal: at(10) }], at(10)]);
    expect(after.terminals.at(-1)).toStrictEqual({
      address: at(10), name: 'task 2', agent: 'first', folder: '/work', state: { kind: 'starting' }, since: 50_000, conversation: { id: 'c2' }, written: { name: 'task 2', at: 5, conversation: 'c2', isKnown: true }, works, note: 'ask Ann', stands: { at: spot('code'), awaits, passedAt: 300, trail: { since: 50_000 } },
    });
  });

  it('is told that the conversation is gone when it is, and can begin a fresh one in its place', () => {
    const outcome = done(desk, goOn(2), { isLost: true });
    expect([outcome.effects, outcome.opened, outcome.but, boardOf(outcome.desk).closed[0]?.isLost, cards(outcome.desk)]).toStrictEqual([[], null, 'The conversation of "task 2" is not there any more: its agent has thrown it away.', true, '1 plan, 2* code, 3 plan']);
    const fresh = done(outcome.desk, goOn(2, true), { isLost: true }).desk;
    expect([cards(fresh), fresh.terminals.at(-1)]).toMatchObject(['1 plan, 10 code, 3 plan', { name: 'task 2', conversation: null, note: 'ask Ann', written: { name: 'task 2', conversation: null } }]);
    // Something was said there before, so when it is closed again its card stays.
    expect(cards(does(fresh, close(10)))).toBe('1 plan, 10* code, 3 plan');
    // One whose agent has never said which conversation it is in has none to go on with.
    const nameless = does(deskOf(terminal(1, 'plan', { conversation: null })), close(1));
    expect(done(nameless, goOn(1)).but).toMatch(/is not there any more/u);
  });

  it('leads to the terminal that has the conversation open already, and the card stays', () => {
    const elsewhere = comesTo(desk, 3, 'c2');
    expect([cards(elsewhere), done(elsewhere, goOn(2)).opened, cards(does(elsewhere, goOn(2)))]).toStrictEqual(['1 plan, 2* code, 3 plan', at(3), '1 plan, 2* code, 3 plan']);
  });

  it('within a moment it is the same terminal again', () => {
    const leaves = done(deskOf(terminal(1, 'plan')), { kind: 'let-go', terminal: at(1) }).desk;
    expect([cards(leaves), done(leaves, goOn(1)).opened, cards(does(leaves, goOn(1)))]).toStrictEqual(['1* plan', at(1), '1 plan']);
  });

  it('what the person has done with the card before can still be taken back', () => {
    const after = does(desk, { kind: 'change-workflow', workflow: 'shop', change: { what: 'widths', widths: { PM: 150 } } }, puts(2, 'plan'), goOn(2));
    expect([cards(after), cards(does(after, { kind: 'undo' }))]).toStrictEqual(['1 plan, 10 plan, 3 plan', '1 plan, 10 code, 3 plan']);
    // That it was closed is no step any more: it is open again. The others are still there.
    expect(boardOf(does(after, { kind: 'undo' })).steps.map(({ kind }) => kind)).toStrictEqual(['workflow']);
  });

  it('also when it had gone to another stage together with its workflow', () => {
    const after = does(desk, { kind: 'change-workflow', workflow: 'shop', change: { what: 'drop-stage', stage: 'code', to: 'plan' } }, { kind: 'take-workflow-off', workflow: 'shop' }, { kind: 'undo' }, goOn(2));
    expect([cards(after), cards(does(after, { kind: 'undo' }))]).toStrictEqual(['1 plan, 10 plan, 3 plan', '1 plan, 10 code, 3 plan']);
    // Those that are off the board stand before it as before.
    const without = does(desk, close(1), { kind: 'add-workflow', text: '{"name":"Blog","stages":["Draft"]}' }, { kind: 'place', terminal: at(2), at: { workflow: 'blog', stage: 'draft' } }, { kind: 'take-workflow-off', workflow: 'shop' }, goOn(2));
    expect([cards(without), cards(does(without, { kind: 'undo' }))]).toStrictEqual(['10 draft, 3 -', '1* plan, 10 draft, 3 plan']);
  });

  it('and when the new one is closed and off the board, the old card does not come back with that', () => {
    const over = does(desk, puts(2, 'plan'), goOn(2), { ...puts(10, 'pr'), who: null } as Deed, close(10), { kind: 'take-off', terminal: at(10) });
    const undone = [1, 2, 3, 4].map((count) => cards(does(over, ...Array.from({ length: count }, (): Deed => ({ kind: 'undo' })))));
    expect([cards(over), ...undone]).toStrictEqual(['1 plan, 3 plan', '1 plan, 10* pr, 3 plan', '1 plan, 10* pr, 3 plan', '1 plan, 10* plan, 3 plan', '1 plan, 10* code, 3 plan']);
  });

  it('is only for a person at this computer, with an agent this program knows, and for a card that is there', () => {
    const strange = withBoard(desk, { closed: boardOf(desk).closed.map((one) => ({ ...one, agent: 'second' })) });
    expect([command(desk, goOn(2), { by: { kind: 'person', at: 'away' } }), command(strange, goOn(2)), command(desk, goOn(1)), command(desk, { ...goOn(2), terminal: { machine: 'office', number: 2 } } as Deed)]).toStrictEqual([
      { kind: 'refused', why: 'Only a person at this computer can start this.' }, { kind: 'refused', why: 'This program does not know the agent "second".' }, { kind: 'refused', why: 'This terminal is not here any more.' }, { kind: 'refused', why: 'This terminal is not here any more.' },
    ]);
  });
});

describe('whoever comes to the conversation of a closed card by another way', () => {
  const desk = does(deskOf(terminal(1, 'plan', { stands: { at: spot('plan'), awaits, passedAt: 300 } }), terminal(2), terminal(3, 'code', { group: 3 }), terminal(4, null, { group: 3 })), close(1));

  it('has that card when it has no place of its own: from the form for a new terminal, and with a command in another one', () => {
    const opened = does(desk, { kind: 'open', name: '', agent: 'first', folder: '/work', conversation: { id: 'c1', called: 'x' } });
    expect([cards(opened), opened.terminals.at(-1)?.stands]).toStrictEqual(['10 plan, 2 -, 3 code, 4 -', { at: spot('plan'), awaits, passedAt: 300, trail: { since: 50_000 } }]);
    expect(cards(comesTo(desk, 2, 'c1'))).toBe('2 plan, 3 code, 4 -');
  });

  it('and takes it along to the stage that was named in the form, with those it waits for and with its times', () => {
    const long = does(deskOf(terminal(1, 'plan', { stands: { at: spot('plan'), awaits, passedAt: 300, trail: { since: 20_000 } } })), close(1));
    const opens = (stage: string): Desk => done(long, { kind: 'open', name: '', agent: 'first', folder: '/work', conversation: { id: 'c1', called: 'x' }, at: spot(stage) }, { now: 170_000 }).desk;
    expect([opens('code'), opens('plan')].map((after) => [cards(after), after.terminals.at(-1)?.stands])).toStrictEqual([
      ['10 code', { at: spot('code'), awaits, passedAt: 300, trail: { since: 170_000, last: { stage: 'plan', since: 20_000, until: 170_000, waited: [{ who: 'PM', ms: 150_000 }] } } }],
      ['10 plan', { at: spot('plan'), awaits, passedAt: 300, trail: { since: 20_000 } }],
    ]);
    // Another card of the same conversation stays when somebody goes on with this one.
    const two = comesTo(does(deskOf(terminal(1, 'plan'), terminal(2, 'code')), close(1)), 2, 'c1');
    expect(cards(does(two, close(2), goOn(1)))).toBe('10 plan, 2* code');
  });

  it('and leaves it where it is when it stands at a stage itself, or below another one', () => {
    expect([cards(comesTo(desk, 3, 'c1')), cards(comesTo(desk, 4, 'c1'))]).toStrictEqual(['1* plan, 2 -, 3 code, 4 -', '1* plan, 2 -, 3 code, 4 -']);
    // The card leads there.
    expect([3, 4].map((number) => done(comesTo(desk, number, 'c1'), goOn(1)).opened)).toStrictEqual([at(3), at(4)]);
  });

  it('what they note down there stands in the card too: it is about the conversation', () => {
    const noted = (words: string): readonly (string | null | undefined)[] => boardOf(does(comesTo(desk, 3, 'c1'), { kind: 'note', terminal: at(3), note: words })).closed.map(({ note }) => note);
    expect([noted('ask Ann'), noted(''), boardOf(does(desk, { kind: 'note', terminal: at(3), note: 'ask Ann' })).closed.map(({ note }) => note)]).toStrictEqual([['ask Ann'], [null], [undefined]]);
  });

  it('among several it is the one that was closed the last', () => {
    const twice = done(comesTo(does(desk, puts(2, 'code')), 2, 'c1'), close(2), { now: 90_000 }).desk;
    expect([cards(twice), cards(comesTo(does(twice, { kind: 'open', name: '', agent: 'first', folder: '/work' }), 10, 'c1'))]).toStrictEqual(['1* plan, 2* code, 3 code, 4 -', '1* plan, 10 code, 3 code, 4 -']);
  });
});

describe('those that stood below a closed one', () => {
  const desk = deskOf(terminal(1, 'code', { group: 1 }), terminal(2, null, { group: 1, origin: { by: 'agent', number: 1, name: 'task 1' }, closes: 'done', hadPerson: false }), terminal(3, null, { group: 1 }));

  it('the first of them stands where that one stood, whose card stays too. Closed itself it leaves none', () => {
    const after = does(desk, close(1));
    expect([cards(after), after.terminals.map(({ stands }) => stands), cards(does(after, close(2)))]).toStrictEqual(['1* code, 2 code, 3 -', [{ at: spot('code'), isLent: true, trail: { since: 50_000 } }, undefined], '1* code, 3 code']);
    // Below one that stood nowhere there is no place to inherit.
    expect(does(deskOf(terminal(1, null, { group: 1 }), terminal(2, null, { group: 1 })), close(1)).terminals[0]?.stands).toBeUndefined();
  });

  it('goes back below it when that one is back', () => {
    const back = does(done(desk, { kind: 'let-go', terminal: at(1) }).desk, { kind: 'bring-back', terminal: at(1) });
    expect([cards(back), back.terminals.map(({ stands }) => stands)]).toStrictEqual(['1 code, 2 -, 3 -', [{ at: spot('code') }, { at: null }, undefined]]);
  });

  it('what the person has moved, or waits for, is theirs: it does not close by itself any more, and leaves a card', () => {
    const after = does(desk, close(1));
    const [moved, waits] = [does(after, puts(2, 'plan')), does(after, { kind: 'wait-for', terminal: at(2), who: 'PM', isOver: false })];
    // Also when they have put it where it stood already.
    const same = does(after, puts(2, 'code'));
    expect([moved, waits, same].map(({ terminals: [first] }) => [first?.closes, first?.hadPerson, first?.stands?.isLent])).toStrictEqual([[null, true, undefined], [null, true, undefined], [null, true, undefined]]);
    expect([moved, waits, same].map((one) => cards(does(one, close(2))))).toStrictEqual(['1* code, 2* plan, 3 plan', '1* code, 2* code, 3 code', '1* code, 2* code, 3 code']);
  });
});
