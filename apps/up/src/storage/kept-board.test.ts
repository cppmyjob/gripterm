import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Board, type Desk, type Terminal, boardOf } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DeskFile } from './desk-file';

let folder = '';
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-board-')); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

const file = (): string => path.join(folder, 'desk.json');
const open = (): DeskFile => new DeskFile(folder, 'My computer');
const machine = (): string => open().read(1).desk.machine.id;
const at = (number: number): { machine: string; number: number } => ({ machine: machine(), number });
const spot = (stage: string): { workflow: string; stage: string } => ({ workflow: 'shop', stage });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'stopped', code: null, why: null }, since: 1, conversation: { id: `c${number}` }, ...over });
const CLOSED = { name: 'closed', agent: 'first', folder: '/work', stands: { at: spot('code') }, closedAt: 7 };
function save(terminals: readonly Terminal[], board: Partial<Board> = {}): Desk {
  const desk: Desk = { machine: { id: machine(), name: 'My computer' }, nextNumber: 9, terminals, board: { lanes: [], closed: [], order: [], steps: [], done: [], ...board } };
  open().write(desk);
  return desk;
}
/** The list on the disk is changed by hand, or by another program. */
function change(difference: (kept: { terminals: Record<string, unknown>[]; closed?: unknown; order?: unknown }) => void): void {
  const kept = JSON.parse(readFileSync(file(), 'utf8')) as { terminals: Record<string, unknown>[] };
  difference(kept);
  writeFileSync(file(), JSON.stringify(kept));
}
const beside = (): readonly string[] => readdirSync(folder).filter((name) => name.startsWith('desk.unreadable'));

describe('the next time', () => {
  it('everybody stands where they stood, in the same order, and the cards of closed terminals are there with all they need', () => {
    const works = { model: { id: 'big', full: 'maker-big-5', title: 'Big' }, effort: 'high', at: 3, before: 'c0' };
    const written = { name: 'closed', at: 2, conversation: null, isKnown: true };
    save([terminal(1, { stands: { at: spot('plan') } }), terminal(2, { stands: { at: null } }), terminal(3, { isSilent: true })], { order: [3, 5, 1], closed: [{ ...CLOSED, address: at(5), written, conversation: { id: 'c5' }, works, note: 'ask Ann' }, { ...CLOSED, address: at(6), conversation: null, works: { model: null, effort: 'low', at: 1 }, note: null }] });
    const { desk, copied } = open().read(2);
    expect([copied, desk.terminals.map(({ stands, isSilent }) => [stands, isSilent])]).toStrictEqual([null, [[{ at: spot('plan') }, undefined], [undefined, undefined], [undefined, true]]]);
    // A list without a board says nothing of one, so a program that does not know it finds nothing new there.
    save([terminal(1)]);
    expect([/stands|silent|closed|order/u.test(readFileSync(file(), 'utf8')), 'board' in open().read(2).desk]).toStrictEqual([false, false]);
    expect(boardOf(desk)).toMatchObject({ order: [3, 5, 1], steps: [], closed: [{ ...CLOSED, address: at(5), written, conversation: { id: 'c5' }, works, note: 'ask Ann' }, { ...CLOSED, address: at(6), conversation: null, works: { model: null, effort: 'low', at: 1 } }] });
  });
});

it('when the person had to do with the card of a closed one the last is there the next time', () => {
  save([], { closed: [{ ...CLOSED, address: at(5), conversation: null, lastAt: 9 }, { ...CLOSED, address: at(6), conversation: null }] });
  expect(boardOf(open().read(10).desk).closed.map(({ lastAt }) => lastAt)).toStrictEqual([9, undefined]);
});

it('what an agent has asked for, whom it has named, and that it may go on are there the next time. What was only offered is not, nor where it had come from', () => {
  const awaits = [{ who: 'PM', since: 5 }, { who: 'QA', since: 6, by: 'agent' as const }];
  const all: readonly Partial<Terminal>[] = [
    { stands: { at: spot('test'), wish: { stage: 'pr', since: 7, waitsFor: 'QA', isKnown: true } } }, { stands: { at: spot('test'), wish: { stage: 'pr', since: 7 }, awaits, passedAt: 8 } }, { stands: { at: spot('pr'), mayGo: true } },
  ];
  save([...all.map((over, place) => terminal(place + 1, over)), terminal(4, { stands: { at: spot('plan'), offers: true, own: spot('code'), leads: true }, movedFrom: { at: null } })]);
  const { copied, desk } = open().read(2);
  expect([copied, desk.terminals.map(({ stands, movedFrom }) => [stands, movedFrom])]).toStrictEqual([null, [...all.map(({ stands }) => [stands, undefined]), [{ at: spot('plan') }, undefined]]]);
});

it('a stage that the person has said for one below another is there the next time, and nothing of that is left when it was only for a while', () => {
  const said = { at: spot('code'), leads: true, isSaid: true } as const;
  save([terminal(1, { stands: { at: spot('plan') } }), terminal(2, { stands: said }), terminal(3, { stands: { at: spot('plan'), own: spot('code'), leads: true, isSaid: true } })]);
  expect(open().read(2).desk.terminals.map(({ stands }) => stands)).toStrictEqual([{ at: spot('plan') }, said, { at: spot('plan') }]);
});

describe('something about the board that nobody can read', () => {
  it.each<[string, Parameters<typeof change>[0], unknown]>([
    ['the place of one terminal', ({ terminals }) => { Object.assign(terminals[0] ?? {}, { stands: 'plan' }); }, [[undefined, { at: spot('plan') }], [5], [5, 1]]],
    ['how long it was where', ({ terminals }) => { Object.assign(terminals[0] ?? {}, { stands: { at: spot('plan'), trail: { since: 5, past: [{ stage: 'plan', ms: 'long', times: 1 }] } } }); }, [[undefined, { at: spot('plan') }], [5], [5, 1]]],
    ['whether a card may go after one', ({ terminals }) => { Object.assign(terminals[0] ?? {}, { stands: { at: spot('plan'), leads: 'maybe' } }); }, [[undefined, { at: spot('plan') }], [5], [5, 1]]],
    ['whether the person has said it', ({ terminals }) => { Object.assign(terminals[0] ?? {}, { stands: { at: spot('plan'), leads: true, isSaid: 'yes' } }); }, [[undefined, { at: spot('plan') }], [5], [5, 1]]],
    ['a closed card without its folder', (kept) => { kept.closed = [{ number: 7 }, ...kept.closed as readonly object[]]; }, [[{ at: spot('plan') }, { at: spot('plan') }], [5], [5, 1]]],
    ['closed cards that are no list', (kept) => { kept.closed = 'none'; }, [[{ at: spot('plan') }, { at: spot('plan') }], [], [5, 1]]],
    ['an order with words in it', (kept) => { kept.order = [5, 'first', 1]; }, [[{ at: spot('plan') }, { at: spot('plan') }], [5], [5, 1]]],
  ])('costs only that and not the list, and the whole of it stays beside: %s', (_what, difference, left) => {
    save([terminal(1, { stands: { at: spot('plan') } }), terminal(2, { stands: { at: spot('plan') } })], { closed: [{ ...CLOSED, address: at(5), conversation: { id: 'c5' } }], order: [5, 1] });
    change(difference);
    const before = readFileSync(file(), 'utf8');
    const { desk, putAside, copied } = open().read(2);
    expect([desk.terminals.map(({ name }) => name), putAside, copied !== null && 'to' in copied ? readFileSync(copied.to, 'utf8') : copied]).toStrictEqual([['task 1', 'task 2'], null, before]);
    expect([desk.terminals.map(({ stands }) => stands), boardOf(desk).closed.map(({ address }) => address.number), boardOf(desk).order]).toStrictEqual(left);
    // Nothing was written since, so the next start does not leave another copy.
    open().read(3);
    expect(beside().length).toBe(1);
  });

  it('costs the list nothing either when no copy can be made of it', () => {
    save([terminal(1)]);
    change(({ terminals }) => { Object.assign(terminals[0] ?? {}, { stands: 'plan' }); });
    mkdirSync(path.join(folder, `desk.unreadable-${Math.round(statSync(file()).mtimeMs)}.json`));
    const { desk, copied } = open().read(2);
    expect([desk.terminals.map(({ name }) => name), copied]).toStrictEqual([['task 1'], { refused: expect.stringMatching(/Error/u) as unknown }]);
  });
});

it('that the words of a stage are offered is not written down, and gone with the window', () => {
  const stands = { at: spot('plan'), offers: true } as const;
  save([terminal(1, { stands })], { closed: [{ ...CLOSED, address: at(5), conversation: { id: 'c5' }, stands }] });
  const { desk, copied } = open().read(2);
  expect([copied, desk.terminals[0]?.stands, boardOf(desk).closed[0]?.stands]).toStrictEqual([null, { at: spot('plan') }, { at: spot('plan') }]);
});

it('whom the person waits for is there the next time too, since when, and what they have passed on; and that a place is only lent', () => {
  const stands = { at: spot('plan'), awaits: [{ who: 'PM', since: 5 }, { who: 'release 2', since: 6 }], passedAt: 7 };
  const loose = { at: null, awaits: [{ who: 'PM', since: 5 }], passedAt: 5 };
  save([terminal(1, { stands }), terminal(2, { stands: { at: spot('code'), isLent: true } }), terminal(3, { stands: loose })], { closed: [{ ...CLOSED, address: at(5), conversation: { id: 'c5' }, stands, isLost: true }] });
  const { desk, copied } = open().read(2);
  expect([copied, desk.terminals.map((one) => one.stands)]).toStrictEqual([null, [stands, { at: spot('code'), isLent: true }, loose]]);
  // That its agent has thrown the conversation away is looked for anew.
  expect(boardOf(desk).closed.map((one) => [one.stands, one.isLost])).toStrictEqual([[stands, undefined]]);
  change(({ terminals }) => { Object.assign(terminals[0] ?? {}, { stands: { at: spot('plan'), awaits: ['PM'] } }); });
  expect(open().read(2).desk.terminals.map((one) => one.stands)).toStrictEqual([undefined, { at: spot('code'), isLent: true }, loose]);
});
