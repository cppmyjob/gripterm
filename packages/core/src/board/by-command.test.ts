import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import { type Desk, find } from '../desk/desk';
import { type Outcome, obey } from '../desk/obey';
import type { Terminal } from '../terminal/terminal';
import { type Spot, type Standing, laneOf } from './board';
import { boardOf, withBoard } from './cards';
import { isSameCommand } from './stages';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const STAGES = '"stages":[{"name":"Plan","say":"/plan"},{"name":"Code","say":"/code {name}"},{"name":"Review","say":"/review-code","askMe":true},"Fixes",{"name":"Test","say":"/test it"},{"name":"Once more","say":"/test again"}]';
const SHOP = laneOf('shop', `{"people":["PM"],"agentsMove":false,${STAGES}}`, undefined);
const BLOG = laneOf('blog', '{"stages":[{"name":"Draft","say":"/draft"},{"name":"Plan","say":"/plan"}]}', undefined);
const spot = (stage: string, workflow = 'shop'): Spot => ({ workflow, stage });
const terminal = (number: number, stands: Standing | undefined, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'working' }, since: 100, conversation: { id: `c${number}` }, ...(stands === undefined ? {} : { stands }), ...over });
const deskOf = (...terminals: readonly Terminal[]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals }, { lanes: [SHOP, BLOG] });
const command = (desk: Desk, deed: Deed): Outcome => obey(desk, { by: HERE, deed }, { now: 300, agents: ['first'] });
function does(desk: Desk, deed: Deed): Desk {
  const outcome = command(desk, deed);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const gives = (desk: Desk, what: string, number = 1, isFirst = false): Desk => does(desk, { kind: 'by-command', terminal: at(number), command: what, isFirst });
const where = (desk: Desk, number = 1): string | null => { const { workflow, stage } = find(desk, at(number))?.stands?.at ?? {}; return stage === undefined ? null : `${workflow}/${stage}`; };

describe('a command that the person gives an agent', () => {
  it.each<[string, Standing | undefined, string, string | null]>([
    ['takes its card to the stage that is for it', { at: spot('plan') }, '/review-code', 'shop/review'], ['however the agent is given it', { at: spot('plan') }, '$review-code', 'shop/review'], ['also with the name of its plugin', { at: spot('plan') }, '/nm:review-code', 'shop/review'],
    ['in its own workflow, whatever there is in another one', { at: spot('code') }, '/plan', 'shop/plan'], ['and not to another workflow', { at: spot('code') }, '/draft', 'shop/code'], ['and not when two stages have it', { at: spot('code') }, '/test', 'shop/code'],
    ['and not for one that no stage has', { at: spot('code') }, '/clear', 'shop/code'], ['that is in no workflow onto the board, when there is only one such stage on all of it', undefined, '/draft', 'blog/draft'], ['and not when nobody knows where', { at: null }, '/plan', null],
  ])('%s', (_what, stands, what, there) => {
    expect(where(gives(deskOf(terminal(1, stands)), what))).toBe(there);
  });

  it('is a step of theirs: it can be taken back, and the words of the stage are not offered any more', () => {
    const before = deskOf(terminal(1, { at: spot('plan'), awaits: [{ who: 'PM', since: 5 }], offers: true }));
    const after = gives(before, '/code');
    expect([find(after, at(1))?.stands, boardOf(after).steps]).toMatchObject([{ at: spot('code'), awaits: [{ who: 'PM', since: 5 }] }, [{ kind: 'card', name: 'task 1', told: { command: '/code', at: 300 } }]]);
    expect([find(after, at(1))?.stands?.offers, where(does(after, { kind: 'undo' }))]).toStrictEqual([undefined, 'shop/plan']);
    // It stands there already: there is no step, and nothing is offered any more.
    const there = gives(before, '/plan');
    expect([where(there), find(there, at(1))?.stands?.offers, boardOf(there).steps]).toStrictEqual(['shop/plan', undefined, []]);
    // Its terminal may be gone by now.
    expect(command(before, { kind: 'by-command', terminal: at(7), command: '/plan', isFirst: false })).toMatchObject({ kind: 'refused' });
  });

  it('is more than what its agent has asked for, and that is not told that it may', () => {
    const asks = deskOf(terminal(1, { at: spot('plan'), wish: { stage: 'review', since: 7 } }));
    expect([gives(asks, '/review-code'), gives(asks, '/code')].map((desk) => { const { at: to, wish, mayGo } = find(desk, at(1))?.stands ?? { at: null }; return [to?.stage, wish, mayGo]; })).toStrictEqual([['review', undefined, undefined], ['code', undefined, undefined]]);
  });

  it('takes the line of one that stands below another to that stage of the same work, and the card stays', () => {
    const origin = { by: 'agent', number: 1, name: 'task 1' } as const;
    const both = (stands: Standing | undefined): Desk => deskOf(terminal(1, stands, { group: 1 }), terminal(2, undefined, { group: 1, origin }));
    const after = gives(both({ at: spot('plan') }), '/review-code', 2);
    expect([where(after), find(after, at(2))?.stands, boardOf(after).steps]).toMatchObject(['shop/plan', { at: spot('review'), leads: true, isSaid: true }, [{ told: { command: '/review-code' } }]]);
    expect(where(gives(both(undefined), '/draft', 2), 2)).toBeNull();
    // What it was opened with the other agent has said.
    expect(where(gives(both({ at: spot('plan') }), '/review-code', 2, true), 2)).toBeNull();
  });

  it('is not said twice: words that wait there with the same one are not sent any more, whether the card goes or not', () => {
    const waiting = (text: string, of: 'file' | 'stage' = 'stage'): Desk => deskOf(terminal(1, { at: spot('plan') }, { toSend: { text, of } }));
    const left = (desk: Desk): string | null => find(desk, at(1))?.toSend?.text ?? null;
    expect([left(gives(waiting('/review-code SHOP-1'), '/review-code')), left(gives(waiting('/test it'), '/test'))]).toStrictEqual([null, null]);
    // Those of the stage it leaves would bring the card back.
    expect(left(gives(waiting('/plan'), '/review-code'))).toBeNull();
    // It stays where it is, and words of their own are for the agent wherever that stands.
    expect([left(gives(waiting('/plan'), '/clear')), left(gives(waiting('And the tests', 'file'), '/review-code'))]).toStrictEqual(['/plan', 'And the tests']);
  });
});

it('a command is the same with a slash and with a dollar, and with the name of its plugin when only one of them has that', () => {
  expect(([['/review', '$review'], ['/nm:review', '/review'], ['/nm:review', '$nm:review'], ['/nm:review', '/other:review'], ['/review', '/reviews'], ['/', '/'], ['', '']] as const).map(([one, other]) => isSameCommand(one, other))).toStrictEqual([true, true, true, false, false, false, false]);
});
