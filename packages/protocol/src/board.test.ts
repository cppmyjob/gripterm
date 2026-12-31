import { type Board, type Desk, type Terminal, NO_BOARD, laneOf } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { boardLetter } from './board';
import { type PageLetter, readPageLetter, readProgramLetter, writeLetter } from './letters';

const HOME = { machine: 'home', number: 1 };
const SHOP = laneOf('shop', '{"name":"Shop","people":["PM"],"widths":{"PM":150},"team":7,"stages":[{"id":"plan","name":"Plan","colour":"red"},{"name":"Code","say":"/code","optional":true,"backTo":"plan","tooOften":3,"askMe":true,"with":{"PM":"answers"}}]}', undefined);
const terminal = (number: number, stage?: string): Terminal => ({ address: { machine: 'home', number }, name: `task ${number}`, agent: 'first', folder: '/work/secret', state: { kind: 'idle' }, since: 1, conversation: { id: 'c1' }, ...(stage === undefined ? {} : { stands: { at: { workflow: 'SHOP', stage } } }) });
const deskOf = (terminals: readonly Terminal[], board: Partial<Board> = {}): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals, board: { ...NO_BOARD, lanes: [SHOP], ...board } });
const closed = { address: { machine: 'home', number: 2 }, name: 'closed', agent: 'first', folder: '/work/secret', conversation: { id: 'c2' }, stands: { at: { workflow: 'shop', stage: 'code' } }, closedAt: 4000 };

describe('the letter about the board', () => {
  const letter = boardLetter(deskOf([terminal(3), terminal(1, 'Plan'), terminal(4, 'test')], { closed: [{ ...closed, note: 'ask Ann' }], order: [4] }), 5000);

  it('says what the stages are and where everybody stands, in their order', () => {
    expect(letter.lanes).toStrictEqual([{ id: 'shop', wrong: null, workflow: { name: 'Shop', agentsMove: true, people: ['PM'], widths: { PM: 150 }, stages: [
      { id: 'plan', name: 'Plan', say: '', optional: false, backTo: null, tooOften: null, askMe: false, with: {} },
      { id: 'code', name: 'Code', say: '/code', optional: true, backTo: 'plan', tooOften: 3, askMe: true, with: { PM: 'answers' } },
    ] } }]);
    expect(letter.cards).toStrictEqual([
      { address: { machine: 'home', number: 4 }, at: null, isGone: true, closed: null },
      { address: HOME, at: { workflow: 'shop', stage: 'plan' }, isGone: false, closed: null },
      { address: { machine: 'home', number: 2 }, at: { workflow: 'shop', stage: 'code' }, isGone: false, closed: { name: 'closed', agent: 'first', note: 'ask Ann', forMs: 1000 } },
      { address: { machine: 'home', number: 3 }, at: null, isGone: false, closed: null },
    ]);
  });

  it('says nothing of folders and conversations: it may go to another computer', () => {
    expect(JSON.stringify(letter)).not.toMatch(/secret|"c[12]"/u);
  });

  it('arrives as it was written, also about a file nobody can read and a card nobody has written on', () => {
    const broken = boardLetter(deskOf([], { lanes: [laneOf('a', '{', undefined), { ...SHOP, wrong: { why: 'It cannot be opened', line: null } }], closed: [closed], steps: [{ kind: 'closing', numbers: [2], name: 'x' }] }), 0);
    expect(broken).toMatchObject({ canUndo: true, lanes: [{ id: 'a', workflow: null, wrong: { line: 1 } }, { id: 'shop', workflow: { name: 'Shop' }, wrong: { line: null } }], cards: [{ closed: { note: null, forMs: 0 } }] });
    expect([letter, broken].map((one) => readProgramLetter(writeLetter(one)))).toStrictEqual([{ ok: true, letter }, { ok: true, letter: broken }]);
  });

  it.each<[string, object]>([
    ['widths in words', { lanes: [{ ...letter.lanes[0], workflow: { ...letter.lanes[0]?.workflow, widths: { PM: 'wide' } } }] }],
    ['a list for who does what', { lanes: [{ ...letter.lanes[0], workflow: { ...letter.lanes[0]?.workflow, stages: [{ ...letter.lanes[0]?.workflow?.stages[0], with: ['PM'] }] } }] }],
    ['a card without a place', { cards: [{ address: HOME, isGone: false, closed: null }] }],
  ])('is not taken with %s', (_what, over) => {
    expect(readProgramLetter(writeLetter({ ...letter, ...over }))).toStrictEqual({ ok: false, why: 'unreadable' });
  });
});

it('what a person does on the board arrives as it was written', () => {
  const at = { workflow: 'shop', stage: 'plan' };
  const letters: readonly PageLetter[] = ([
    { kind: 'place', terminal: HOME, at }, { kind: 'place', terminal: HOME, at: null, before: null }, { kind: 'place', terminal: HOME, at, before: { machine: 'home', number: 2 } }, { kind: 'take-off', terminal: HOME }, { kind: 'undo' },
  ] as const).map((deed) => ({ kind: 'command', id: 'a1', deed }));
  expect(letters.map((one) => readPageLetter(writeLetter(one)))).toStrictEqual(letters.map((letter) => ({ ok: true, letter })));
  expect(readPageLetter('{"v":1,"kind":"command","id":"a1","deed":{"kind":"place","terminal":{"machine":"home","number":1},"at":"plan"}}')).toStrictEqual({ ok: false, why: 'unreadable' });
});
