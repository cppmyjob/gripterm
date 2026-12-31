import { describe, expect, it } from 'vitest';
import type { Works } from '../agent/works';
import type { Author, Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { type News, learn } from './learn';
import { type Outcome, obey } from './obey';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const HERE: Author = { kind: 'person', at: 'here' };
const BIG = { id: 'big', full: 'maker-big-5', title: 'Big' };
const CHOSEN: Works = { model: BIG, effort: 'high' };
const EMPTY: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 1, terminals: [] };
const obeys = (desk: Desk, deed: Deed, now: number, by: Author): Outcome => obey(desk, { by, deed }, { now, agents: ['first-agent'], guarded: { 'first-agent': new Set() } });
function does(desk: Desk, deed: Deed, now = 100, by: Author = HERE): Desk {
  const outcome = obeys(desk, deed, now, by);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const opens = (works?: Works): Extract<Deed, { kind: 'open' }> => ({ kind: 'open', name: 'SHOP-101', agent: 'first-agent', folder: '/shop', works });
const hears = (desk: Desk, now: number, ...news: readonly News[]): Desk => news.reduce((before, one) => learn(before, at(1), one, now), desk);
const worksOn = ({ terminals }: Desk, number = 1): Terminal['works'] => terminals.find(({ address }) => address.number === number)?.works;
const WORKING: News = { kind: 'state', state: { kind: 'working' } };

describe('the model that was chosen for a terminal', () => {
  it('is known with it, and so is when that was. Nothing is known of one for which nobody has chosen anything', () => {
    expect([worksOn(does(EMPTY, opens(CHOSEN))), worksOn(does(EMPTY, opens({ model: null, effort: 'high' })))]).toStrictEqual([{ ...CHOSEN, at: 100 }, { model: null, effort: 'high', at: 100 }]);
    expect([opens(), opens({ model: null, effort: null })].map((deed) => 'works' in (does(EMPTY, deed).terminals[0] ?? {}))).toStrictEqual([false, false]);
  });

  it('may be chosen by an agent too', () => {
    const two = does(does(EMPTY, opens()), { ...opens(CHOSEN), name: 'the test' }, 200, { kind: 'agent', terminal: at(1) });
    expect(worksOn(two, 2)).toStrictEqual({ ...CHOSEN, at: 200 });
  });

  it('is refused when it is no name of one: it goes into a command line', () => {
    const strange = { model: { ...BIG, id: '--all' }, effort: null };
    expect(obeys(EMPTY, opens(strange), 100, HERE)).toStrictEqual({ kind: 'refused', why: 'This is no name of a model or an effort.' });
  });

  it('is another one when its program was started with another one', () => {
    const later = { model: { ...BIG, id: 'small' }, effort: 'low' };
    expect(worksOn(hears(does(EMPTY, opens(CHOSEN)), 300, { kind: 'started-with', works: later }))).toStrictEqual({ ...later, at: 300 });
  });
});

describe('the conversation before, where the person may have changed the model', () => {
  const inFirst = hears(does(EMPTY, opens(CHOSEN)), 150, { kind: 'conversation', id: 'aaaaaaaa' });
  const worked = hears(inFirst, 200, WORKING, { kind: 'state', state: { kind: 'idle' } });

  it('is remembered when the terminal goes on to another one, also when that one is left before anything was said there', () => {
    const cleared = hears(worked, 300, { kind: 'conversation', id: 'bbbbbbbb', continues: true });
    const again = hears(cleared, 400, { kind: 'conversation', id: 'cccccccc', byThePerson: true });
    expect([worksOn(worked)?.before, worksOn(cleared)?.before, worksOn(again)?.before]).toStrictEqual([undefined, 'aaaaaaaa', 'aaaaaaaa']);
  });

  it('is remembered when the person starts over', () => {
    const over = does(hears(worked, 300, { kind: 'ended', code: 0, why: null }), { kind: 'restart', terminal: at(1), fresh: true }, 400);
    expect(worksOn(over)).toStrictEqual({ ...CHOSEN, at: 100, before: 'aaaaaaaa' });
  });

  it('is not remembered when nobody has said anything there, nor for one for which nothing was chosen', () => {
    expect(worksOn(hears(inFirst, 300, { kind: 'conversation', id: 'bbbbbbbb' }))).toStrictEqual({ ...CHOSEN, at: 100 });
    const plain = hears(does(EMPTY, opens()), 200, { kind: 'conversation', id: 'aaaaaaaa' }, WORKING, { kind: 'conversation', id: 'bbbbbbbb' });
    expect(plain.terminals.map((terminal) => 'works' in terminal)).toStrictEqual([false]);
  });
});
