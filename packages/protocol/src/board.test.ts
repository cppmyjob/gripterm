import { type Board, type Desk, NO_BOARD, type Settings, type Standing, type Terminal, USUAL_SETTINGS, laneOf } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { boardLetter } from './board';
import { type PageLetter, deskLetter, readPageLetter, readProgramLetter, writeLetter } from './letters';

const HOME = { machine: 'home', number: 1 };
const SHOP = laneOf('shop', '{"name":"Shop","people":["PM"],"widths":{"PM":150},"team":7,"stages":[{"id":"plan","name":"Plan","colour":"red"},{"name":"Code","say":"/code","optional":true,"backTo":"plan","tooOften":3,"askMe":true,"with":{"PM":"answers"}}]}', undefined);
const terminal = (number: number, stage?: string, over: Partial<Terminal> = {}): Terminal => ({ address: { machine: 'home', number }, name: `task ${number}`, agent: 'first', folder: '/work/secret', state: { kind: 'idle' }, since: 1, conversation: { id: 'c1' }, ...(stage === undefined ? {} : { stands: { at: { workflow: 'SHOP', stage } } }), ...over });
const deskOf = (terminals: readonly Terminal[], board: Partial<Board> = {}): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals, board: { ...NO_BOARD, lanes: [SHOP], ...board } });
const closed = { address: { machine: 'home', number: 2 }, name: 'closed', agent: 'first', folder: '/work/secret', conversation: { id: 'c2' }, stands: { at: { workflow: 'shop', stage: 'code' } }, closedAt: 4000 };

describe('the letter about the board', () => {
  const awaits = [{ who: 'PM', since: 3000 }, { who: 'release 2', since: 4500 }];
  const letter = boardLetter(deskOf([terminal(3, undefined, { stands: { at: { workflow: 'shop', stage: 'code' }, offers: true } }), terminal(1, undefined, { stands: { at: { workflow: 'SHOP', stage: 'Plan' }, awaits, passedAt: 4500 } }), terminal(4, 'test')], { closed: [{ ...closed, note: 'ask Ann', isLost: true }], order: [4] }), 5000);

  it('says what the stages are and where everybody stands, in their order', () => {
    expect(letter.lanes).toStrictEqual([{ id: 'shop', wrong: null, workflow: { name: 'Shop', agentsMove: true, people: ['PM'], widths: { PM: 150 }, stages: [
      { id: 'plan', name: 'Plan', say: '', optional: false, backTo: null, tooOften: null, askMe: false, with: {} },
      { id: 'code', name: 'Code', say: '/code', optional: true, backTo: 'plan', tooOften: 3, askMe: true, with: { PM: 'answers' } },
    ] } }]);
    expect(letter.cards).toStrictEqual([
      { address: { machine: 'home', number: 4 }, at: null, isGone: true, awaits: [], offers: false, closed: null },
      { address: HOME, at: { workflow: 'shop', stage: 'plan' }, isGone: false, awaits: [{ who: 'PM', forMs: 2000 }, { who: 'release 2', forMs: 500 }], offers: false, closed: null },
      { address: { machine: 'home', number: 2 }, at: { workflow: 'shop', stage: 'code' }, isGone: false, awaits: [], offers: false, closed: { name: 'closed', agent: 'first', note: 'ask Ann', forMs: 1000, isLost: true } },
      { address: { machine: 'home', number: 3 }, at: { workflow: 'shop', stage: 'code' }, isGone: false, awaits: [], offers: true, closed: null },
    ]);
  });

  it('says of a line whose stage the person has said that it is so, and of nobody else', () => {
    const spot = { workflow: 'shop', stage: 'code' };
    const said = boardLetter(deskOf([terminal(1, undefined, { stands: { at: spot, leads: true, isSaid: true } }), terminal(2, undefined, { stands: { at: spot, leads: true } }), terminal(3, undefined, { stands: { at: spot, own: spot, leads: true, isSaid: true } })]), 0);
    expect(said.cards.map((card) => card.isSaid)).toStrictEqual([true, undefined, undefined]);
    expect(readProgramLetter(writeLetter(said))).toStrictEqual({ ok: true, letter: said });
  });

  it('says how long ago the person had to do with the card of a closed one, when that was after it was closed', () => {
    const both = boardLetter(deskOf([], { closed: [{ ...closed, lastAt: 4700 }, { ...closed, address: { machine: 'home', number: 5 } }] }), 5000);
    expect(both.cards.map((card) => card.closed?.lastMs)).toStrictEqual([300, undefined]);
    expect(readProgramLetter(writeLetter(both))).toStrictEqual({ ok: true, letter: both });
  });

  it('says that a card has gone after a command, as long as that is the last the person has done', () => {
    const spot = { workflow: 'shop', stage: 'code' };
    const step = { kind: 'card', name: 'x', own: { number: 1, before: { at: null }, after: { at: spot } }, closed: null, below: [], went: [] } as const;
    const told = { ...step, told: { command: '/code', at: 4200 } };
    const all = [[told], [told, step], [step]].map((steps) => boardLetter(deskOf([terminal(1, 'code')], { steps }), 5000));
    expect(all.map((one) => one.step)).toStrictEqual([{ number: 1, at: spot, command: '/code', id: 4200, agoMs: 800 }, undefined, undefined]);
    expect(all.map((one) => readProgramLetter(writeLetter(one)))).toStrictEqual(all.map((one) => ({ ok: true, letter: one })));
  });

  it('says nothing of folders and conversations: it may go to another computer', () => {
    expect(JSON.stringify(letter)).not.toMatch(/secret|"c[12]"/u);
  });

  it('arrives as it was written, also about a file nobody can read and a card nobody has written on', () => {
    const broken = boardLetter(deskOf([], { lanes: [laneOf('a', '{', undefined), { ...SHOP, wrong: { why: 'It cannot be opened', line: null } }], closed: [closed], steps: [{ kind: 'closing', numbers: [2], name: 'x', went: [] }] }), 0);
    expect(broken).toMatchObject({ canUndo: true, lanes: [{ id: 'a', workflow: null, wrong: { line: 1 } }, { id: 'shop', workflow: { name: 'Shop' }, wrong: { line: null } }], cards: [{ closed: { note: null, forMs: 0, isLost: false } }] });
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

it('with whom the person works at a stage comes to the page with the settings', () => {
  const settings = { ...USUAL_SETTINGS, begins: [{ workflow: 'shop', stage: 'plan', agent: 'second', model: 'big', effort: 'high' }, { workflow: 'shop', stage: 'code', agent: 'first' }] };
  const taken = (begins: unknown): boolean => readProgramLetter(JSON.stringify({ v: 1, kind: 'settings', settings: { ...settings, begins } })).ok;
  expect([readProgramLetter(writeLetter({ kind: 'settings', settings })), taken('plan'), taken([{ stage: 'plan', agent: 'first' }])]).toStrictEqual([{ ok: true, letter: { kind: 'settings', settings } }, false, false]);
});

it('how the board looks in a window arrives as it was written, from the page and back to it', () => {
  const board = { open: true, folded: ['shop'], order: ['blog', 'shop'] };
  const settings = { ...USUAL_SETTINGS, board };
  expect([readPageLetter(writeLetter({ kind: 'arrange-board', board })), readProgramLetter(writeLetter({ kind: 'settings', settings })), readProgramLetter(writeLetter({ kind: 'settings', settings: { ...settings, board: { ...board, open: 'yes' } } as unknown as Settings }))]).toStrictEqual([{ ok: true, letter: { kind: 'arrange-board', board } }, { ok: true, letter: { kind: 'settings', settings } }, { ok: false, why: 'unreadable' }]);
});

it('who has closed a terminal is said with it, when it was not the person', () => {
  const leaving = [{ terminal: terminal(1), below: [], since: 0, byItself: true }, { terminal: terminal(2), below: [], since: 0 }];
  const letter = deskLetter({ ...deskOf([]), leaving }, { now: 0, version: { number: '0', commit: 'x' }, system: 'windows', windowsBuild: null, folder: '/', agents: [] });
  expect([letter.leaving.map(({ byItself }) => byItself), readProgramLetter(writeLetter(letter))]).toStrictEqual([[true, undefined], { ok: true, letter }]);
});

it('whoever has the turn instead of the person is said with the terminal, and then nothing there calls', () => {
  const stands = { at: { workflow: 'shop', stage: 'plan' }, awaits: [{ who: 'PM', since: 3000 }], passedAt: 3000 };
  const asks = { reason: { kind: 'asks', since: 2000 } } as const;
  const letter = deskLetter(deskOf([terminal(1, undefined, { stands, ...asks }), terminal(2, undefined, asks), terminal(3, undefined, { stands, reason: { kind: 'asks', since: 4000 } })]), { now: 5000, version: { number: '0', commit: 'x' }, system: 'windows', windowsBuild: null, folder: '/', agents: [] });
  expect(letter.terminals.map(({ turn, call, reason }) => [turn, call, reason?.kind])).toStrictEqual([[[{ who: 'PM', forMs: 2000 }], null, 'asks'], [null, 2000, 'asks'], [null, 4000, 'asks']]);
  expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
});

it('what its agent asks for is said of a card, where it has moved that itself, and that it may go on', () => {
  const at = { workflow: 'shop', stage: 'plan' };
  const [asks, knows, gone] = ['CODE', 'code', 'test'].map((stage) => ({ at, wish: { stage, since: 3000, ...(stage === 'code' ? { isKnown: true as const, waitsFor: 'PM' } : {}) } }));
  const desk = deskOf([terminal(1, undefined, { stands: asks ?? { at }, movedFrom: { at } }), terminal(2, undefined, { stands: knows ?? { at } }), terminal(3, undefined, { stands: gone ?? { at } }), terminal(4, undefined, { stands: { at, mayGo: true } })]);
  const [board, list] = [boardLetter(desk, 5000), deskLetter(desk, { now: 5000, version: { number: '0', commit: 'x' }, system: 'windows', windowsBuild: null, folder: '/', agents: [] })];
  // Nobody can ask to go to a stage that is not there.
  expect(board.cards.map(({ wish, moved }) => [wish, moved])).toStrictEqual([[{ stage: 'code', forMs: 2000, isKnown: false }, 'by-its-agent'], [{ stage: 'code', forMs: 2000, isKnown: true }, undefined], [undefined, undefined], [undefined, undefined]]);
  expect(list.terminals.map(({ reason, call, mayGo, hears }) => [reason, call, mayGo, hears])).toStrictEqual([[{ kind: 'ready', stage: 'Code', isEarlier: false, forMs: 2000 }, 3000, undefined, null], [null, null, undefined, null], [null, null, undefined, null], [null, null, true, 'after-its-turn']]);
  expect([board, list].map((letter) => readProgramLetter(writeLetter(letter)))).toStrictEqual([board, list].map((letter) => ({ ok: true, letter })));
});

it('whoever works for another one is said to do so, and the other one that it waits for them. Its card may have gone after them', () => {
  const at = { workflow: 'shop', stage: 'plan' };
  const first = terminal(1, 'plan', { group: 1, movedFrom: { at }, hasFollowed: true });
  const part = (number: number, over: Partial<Terminal>): Terminal => terminal(number, 'code', { group: 1, origin: { by: 'agent', number: 1, name: 'task 1' }, ...over });
  const desk = deskOf([first, part(2, { state: { kind: 'working' } }), part(3, { isDone: true })]);
  const [list, board] = [deskLetter(desk, { now: 5000, version: { number: '0', commit: 'x' }, system: 'windows', windowsBuild: null, folder: '/', agents: [] }), boardLetter(desk, 5000)];
  expect(list.terminals.map(({ isAtWork, waitsForIts }) => [isAtWork, waitsForIts])).toStrictEqual([[undefined, true], [true, undefined], [undefined, undefined]]);
  expect(board.cards.map(({ moved, at: where }) => [moved, where?.stage])).toStrictEqual([['after-its-agents', 'plan'], [undefined, 'code'], [undefined, 'code']]);
  expect([list, board].map((letter) => readProgramLetter(writeLetter(letter)))).toStrictEqual([list, board].map((letter) => ({ ok: true, letter })));
});

it('how long a card was at each stage, how often, and for whom the person has waited there is said of it as far as anybody knows', () => {
  const trail = { since: 3000, waited: [{ who: 'PM', ms: 40_000 }], last: { stage: 'plan', since: 1000, until: 3000 }, past: [{ stage: 'code', ms: 500, times: 2 }] };
  const letter = boardLetter(deskOf([terminal(1, undefined, { stands: { at: { workflow: 'shop', stage: 'code' }, trail } }), terminal(2, 'plan'), terminal(3)]), 9000);
  expect(letter.cards.map(({ spent }) => spent)).toStrictEqual([[{ stage: 'code', ms: 6500, times: 3, waited: [{ who: 'PM', ms: 40_000 }] }, { stage: 'plan', ms: 2000, times: 1, waited: [] }], undefined, undefined]);
  expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  expect(readProgramLetter(writeLetter({ ...letter, cards: [{ ...letter.cards[0], spent: [{ stage: 'code', ms: 'long' }] }] } as unknown as typeof letter))).toStrictEqual({ ok: false, why: 'unreadable' });
});

it('where a card was before its agent has moved it is said only as long as that is there', () => {
  const from = (at: Standing['at']): string | undefined => boardLetter(deskOf([terminal(1, 'plan', { movedFrom: { at } })]), 0).cards[0]?.moved;
  expect([from({ workflow: 'shop', stage: 'code' }), from({ workflow: 'shop', stage: 'gone' }), from(null)]).toStrictEqual(['by-its-agent', undefined, 'by-its-agent']);
});

it('what a person does with a card that its agent has moved, or would move, arrives as it was written', () => {
  const letters: readonly PageLetter[] = ([{ kind: 'let-on', terminal: HOME, stage: 'code', allowed: false }, { kind: 'put-back', terminal: HOME }] as const).map((deed) => ({ kind: 'command', id: 'a1', deed }));
  expect(letters.map((one) => readPageLetter(writeLetter(one)))).toStrictEqual(letters.map((letter) => ({ ok: true, letter })));
  // For which stage that is has to be said: the agent may have thought better of it.
  expect(readPageLetter(writeLetter({ kind: 'command', id: 'a1', deed: { kind: 'let-on', terminal: HOME, allowed: true } } as unknown as PageLetter))).toStrictEqual({ ok: false, why: 'unreadable' });
  // An agent says by its own door where it is, and never by this one.
  expect(readPageLetter(writeLetter({ kind: 'command', id: 'a1', deed: { kind: 'at-stage', terminal: HOME, stage: 'Code' } }))).toStrictEqual({ ok: false, why: 'unreadable' });
});

it('an answer says whether that was a step that can be taken back. A program from before says nothing of it', () => {
  const ANSWER = { kind: 'answer', id: 'a1', refused: null, opened: null } as const;
  const all = [ANSWER, { ...ANSWER, isStep: true as const }];
  expect(all.map((letter) => readProgramLetter(writeLetter(letter)))).toStrictEqual(all.map((letter) => ({ ok: true, letter })));
  expect(readProgramLetter(writeLetter({ ...ANSWER, isStep: 'yes' } as unknown as typeof ANSWER))).toStrictEqual({ ok: false, why: 'unreadable' });
});

it('a piece of work for later says what its agent is to hear first, as much of it as anybody reads, and no folder', () => {
  const card = (number: number, later?: { readonly words?: string }): Board['closed'][number] => ({ address: { machine: 'home', number }, name: `task ${number}`, agent: 'first', folder: 'C:\\secret', conversation: null, stands: { at: { workflow: 'shop', stage: 'plan' } }, closedAt: 5, ...(later === undefined ? {} : { later }) });
  const letter = boardLetter(deskOf([], { lanes: [laneOf('shop', '{"stages":[{"name":"Plan","say":"/plan {name}"}]}', undefined)], closed: [card(1, {}), card(2, { words: 'x'.repeat(500) }), card(3, { words: '' }), card(4)] }), 10);
  expect(letter.cards.map((one) => one.closed?.begins)).toStrictEqual(['/plan task 1', 'x'.repeat(300), '', undefined]);
  expect([JSON.stringify(letter).includes('secret'), readProgramLetter(writeLetter(letter))]).toStrictEqual([false, { ok: true, letter }]);
});

it('what a person says of a piece of work that is done arrives as it was written', () => {
  const letters: readonly PageLetter[] = (['is-done', 'open-again', 'drop-done'] as const).map((kind) => ({ kind: 'command', id: 'a1', deed: { kind, terminal: HOME } }));
  expect(letters.map((one) => readPageLetter(writeLetter(one)))).toStrictEqual(letters.map((letter) => ({ ok: true, letter })));
});

it('what a person puts down for later arrives as it was written', () => {
  const PUT = { kind: 'put-down', name: 'SHOP-9', agent: 'first', folder: '/work' } as const;
  const deeds = [PUT, { ...PUT, works: { model: null, effort: 'high' }, words: '', at: { workflow: 'shop', stage: 'plan' }, card: HOME }, { kind: 'open', name: '', agent: 'first', folder: '/work', card: HOME } as const];
  const letters: readonly PageLetter[] = deeds.map((deed) => ({ kind: 'command', id: 'a1', deed }));
  expect(letters.map((one) => readPageLetter(writeLetter(one)))).toStrictEqual(letters.map((letter) => ({ ok: true, letter })));
});

it('what a person does on the board arrives as it was written', () => {
  const at = { workflow: 'shop', stage: 'plan' };
  const letters: readonly PageLetter[] = ([
    { kind: 'place', terminal: HOME, at }, { kind: 'place', terminal: HOME, at: null, before: null }, { kind: 'place', terminal: HOME, at, before: { machine: 'home', number: 2 } }, { kind: 'take-off', terminal: HOME }, { kind: 'undo' },
    { kind: 'place', terminal: HOME, at, who: null }, { kind: 'place', terminal: HOME, at, who: 'PM' }, { kind: 'wait-for', terminal: HOME, who: 'release 2', isOver: true }, { kind: 'go-on', terminal: HOME, fresh: true },
    { kind: 'drop-offer', terminal: HOME }, { kind: 'open', name: '', agent: 'first', folder: '/work', at },
    { kind: 'put', terminal: HOME, text: '/plan', send: true, waits: 'stage' }, { kind: 'send-words-now', terminal: HOME }, { kind: 'take-words-back', terminal: HOME },
    { kind: 'change-workflow', workflow: 'shop', change: { what: 'widths', widths: { PM: 150, stages: null } } },
    { kind: 'add-workflow', text: '{}' }, { kind: 'take-workflow-off', workflow: 'shop' }, ...([
      { what: 'name', name: 'Shop' }, { what: 'agents-move', isOn: false }, { what: 'add-person', who: 'QA' }, { what: 'rename-person', who: 'PM', name: 'Ann' }, { what: 'drop-person', who: 'PM' }, { what: 'does', stage: 'plan', who: 'PM', does: null },
      { what: 'add-stage', name: 'Code', before: null }, { what: 'stage', stage: 'plan', now: { say: '/plan' } }, { what: 'stage', stage: 'plan', now: { name: 'Think', optional: true, backTo: null, tooOften: 3, askMe: true } }, { what: 'move-stage', stage: 'plan', before: 'code' }, { what: 'drop-stage', stage: 'plan', to: 'code' },
    ] as const).map((change) => ({ kind: 'change-workflow', workflow: 'shop', change }) as const),
  ] as const).map((deed) => ({ kind: 'command', id: 'a1', deed }));
  expect(letters.map((one) => readPageLetter(writeLetter(one)))).toStrictEqual(letters.map((letter) => ({ ok: true, letter })));
  expect(readPageLetter('{"v":1,"kind":"command","id":"a1","deed":{"kind":"place","terminal":{"machine":"home","number":1},"at":"plan"}}')).toStrictEqual({ ok: false, why: 'unreadable' });
  expect([{ what: 'stage', stage: 'plan', now: { optional: 'yes' } }, { what: 'everything' }].map((change) => readPageLetter(JSON.stringify({ v: 1, kind: 'command', id: 'a1', deed: { kind: 'change-workflow', workflow: 'shop', change } })).ok)).toStrictEqual([false, false]);
});
