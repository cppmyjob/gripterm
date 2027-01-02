import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { learn } from '../desk/learn';
import { type Outcome, obey } from '../desk/obey';
import type { Terminal } from '../terminal/terminal';
import { laneOf } from './board';
import { boardOf, withBoard } from './cards';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const SHOP = laneOf('shop', '{"people":["PM"],"stages":[{"name":"Plan","say":"/plan"},"Code",{"name":"Review","say":"/review"},"PR"]}', undefined);
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, ...over });
const DESK: Desk = withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals: [terminal(1), terminal(2)] }, { lanes: [SHOP] });
const command = (desk: Desk, deed: Deed, by: Author = HERE): Outcome => obey(desk, { by, deed }, { now: 5000, agents: ['first'], guarded: {} });
const does = (desk: Desk, ...deeds: readonly Deed[]): Desk => deeds.reduce((now, deed) => { const outcome = command(now, deed); if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome.desk; }, desk);
const puts = (stage: string | null, over: Partial<Extract<Deed, { kind: 'place' }>> = {}): Deed => ({ kind: 'place', terminal: at(1), at: stage === null ? null : { workflow: 'shop', stage }, ...over });
/** "review?" when the words of the stage are offered there. */
const stands = (desk: Desk, number = 1): string => { const one = (desk.terminals.find(({ address }) => address.number === number) ?? boardOf(desk).closed.find(({ address }) => address.number === number))?.stands; return `${one?.at?.stage ?? '-'}${one?.offers === true ? '?' : ''}`; };
const UNDO: Deed = { kind: 'undo' };

describe('the words of a stage', () => {
  it('are offered when the person puts a card there, and not at a stage without any, or when somebody else has the turn there', () => {
    expect([puts('plan'), puts('code'), puts(null), puts('review', { who: 'PM' }), puts('review', { who: null })].map((deed) => stands(does(DESK, deed)))).toStrictEqual(['plan?', 'code', '-', 'review', 'review?']);
    // They tell nobody anything, and start nothing.
    const outcome = command(DESK, puts('plan'));
    expect(outcome.kind === 'done' && outcome.effects).toStrictEqual([]);
  });

  it('stay offered while the card only changes its place among the others, and come no second time when they are gone', () => {
    const there = does(DESK, { ...puts('plan'), terminal: at(2) } as Deed, puts('plan'));
    const gone = does(there, { kind: 'drop-offer', terminal: at(1) });
    expect([there, does(there, puts('plan', { before: at(2) })), does(there, puts('plan', { who: null })), gone, does(gone, puts('plan', { before: at(2) }))].map((desk) => stands(desk))).toStrictEqual(['plan?', 'plan?', 'plan?', 'plan', 'plan']);
  });

  it('are gone when the agent takes up a word of the person, with the next move, and when somebody else has the turn', () => {
    const there = does(DESK, puts('plan'));
    expect([learn(there, at(1), { kind: 'answered' }, 6000), does(there, puts('code')), does(there, puts('review')), does(there, { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false })].map((desk) => stands(desk))).toStrictEqual(['plan', 'code', 'review?', 'plan']);
    expect(learn(DESK, at(1), { kind: 'state', state: { kind: 'idle' } }, 6000)).toBe(DESK);
    expect(does(DESK, { kind: 'drop-offer', terminal: at(1) })).toBe(DESK);
    expect(command(there, { kind: 'drop-offer', terminal: at(7) })).toMatchObject({ desk: there });
  });

  it('go with a step that is taken back, and those of the stage before are offered again', () => {
    const there = does(DESK, puts('plan'), puts('review'));
    expect([stands(there), stands(does(there, UNDO)), stands(does(there, UNDO, UNDO))]).toStrictEqual(['review?', 'plan?', '-']);
  });

  it('wait with the card of a closed terminal, and are offered when it goes on', () => {
    const closed = does(DESK, puts('plan'), { kind: 'drop-offer', terminal: at(1) }, { kind: 'close', terminal: at(1) }, puts('review'));
    expect([stands(closed), stands(does(closed, { kind: 'go-on', terminal: at(1), fresh: false }), 10)]).toStrictEqual(['review?', 'review?']);
  });

  it('are no matter of an agent', () => {
    const there = does(DESK, puts('plan'));
    expect([command(there, { kind: 'drop-offer', terminal: at(1) }, { kind: 'agent', terminal: at(1) }).kind, stands(there)]).toStrictEqual(['refused', 'plan?']);
  });
});

describe('a new terminal that begins at a stage', () => {
  const opens = (stage: string): Deed => ({ kind: 'open', name: 'new', agent: 'first', folder: '/work', words: '/plan the shop', at: { workflow: 'shop', stage } });

  it('stands there from the first moment. It has its words already', () => {
    const after = does(DESK, opens('PLAN'));
    expect([stands(after, 10), after.terminals.at(-1)?.stands]).toStrictEqual(['plan', { at: { workflow: 'shop', stage: 'plan' }, trail: { since: 5000 } }]);
  });

  it('is offered the words of that stage when it begins with none, like a card that somebody puts there. Not every stage has some, and one that stands below another has no card', () => {
    const begins = (over: object): string | null => stands(does(DESK, { ...opens('plan'), words: '', ...over } as Deed), 10);
    expect([begins({}), begins({ words: ' ' }), begins({ at: { workflow: 'shop', stage: 'code' } }), begins({ under: at(1) })]).toStrictEqual(['plan?', 'plan?', 'code', 'plan']);
  });

  it('is not opened at one that is gone meanwhile', () => {
    expect(command(DESK, opens('test'))).toStrictEqual({ kind: 'refused', why: 'This stage is not there any more.' });
  });
});
