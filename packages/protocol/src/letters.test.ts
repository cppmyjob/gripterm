import { describe, expect, it } from 'vitest';
import { type Desk, NO_BOARD, laneOf } from '@gripterm/core';
import { type DeskLetter, type PageLetter, type ProgramLetter, deskLetter, readPageLetter, readProgramLetter, writeLetter } from './letters';

const HOME = { machine: 'home', number: 1 };
const SIZE = { cols: 120, rows: 40 };
const VERSION = { number: '0.1.0', commit: 'abc1234' };
/** A terminal in the list, whatever it does. */
const ALONE = { works: null, group: null, openedBy: null, opener: null, canGo: false, closes: null, owed: [], mail: [], hears: null, asks: null };
const SEEN = { address: HOME, name: 'x', agent: 'a', folder: '/', forMs: 0, begun: false, reason: null, turn: null, call: null, note: null, ...ALONE };
const EMPTY: DeskLetter = { kind: 'desk', version: VERSION, machine: { id: 'home', name: 'Home' }, system: 'windows', windowsBuild: null, folder: '/', agents: [], terminals: [], visited: [], leaving: [] };

const FROM_A_PAGE: readonly PageLetter[] = [
  { kind: 'command', id: 'a1', deed: { kind: 'open', name: '', agent: 'first-agent', folder: '/work' } },
  { kind: 'command', id: 'b6', deed: { kind: 'open', name: '', agent: 'first-agent', folder: '/work', works: { model: { id: 'big', full: 'maker-big-5', title: 'Big' }, effort: null } } },
  { kind: 'command', id: 'b5', deed: { kind: 'open', name: '', agent: 'first-agent', folder: '/work', conversation: { id: 'c1', called: 'main talk' } } },
  { kind: 'command', id: 'a2', deed: { kind: 'close', terminal: HOME } },
  { kind: 'command', id: 'b1', deed: { kind: 'forget-folder', folder: '/old' } },
  { kind: 'command', id: 'b2', deed: { kind: 'let-go', terminal: HOME } },
  { kind: 'command', id: 'b3', deed: { kind: 'bring-back', terminal: HOME } },
  { kind: 'command', id: 'a3', deed: { kind: 'rename', terminal: HOME, name: 'x' } },
  { kind: 'command', id: 'a4', deed: { kind: 'restart', terminal: HOME, fresh: true } },
  { kind: 'command', id: 'a5', deed: { kind: 'type', terminal: HOME, text: '\u001B[A' } },
  { kind: 'command', id: 'a6', deed: { kind: 'move', terminal: HOME, before: { machine: 'home', number: 2 } } },
  { kind: 'command', id: 'a7', deed: { kind: 'move', terminal: HOME, before: null } },
  { kind: 'command', id: 'a8', deed: { kind: 'add-folder', terminal: HOME, folder: '/api' } },
  { kind: 'command', id: 'a9', deed: { kind: 'drop-folder', terminal: HOME, folder: '/api' } },
  { kind: 'command', id: 'b4', deed: { kind: 'seen-folders', terminal: HOME } },
  { kind: 'command', id: 'b6', deed: { kind: 'note', terminal: HOME, note: 'waits for Ben' } },
  { kind: 'command', id: 'b7', deed: { kind: 'dismiss', terminal: HOME } },
  { kind: 'view', terminal: HOME },
  { kind: 'view', terminal: null },
  { kind: 'command', id: 'b9', deed: { kind: 'drop-owed', terminal: HOME, from: 12 } },
  { kind: 'command', id: 'c1', deed: { kind: 'close-finished', terminal: HOME } },
  { kind: 'room', size: SIZE },
  { kind: 'watch', terminal: HOME },
  { kind: 'unwatch', terminal: HOME },
  { kind: 'seen', terminal: HOME, chars: 0 },
  { kind: 'turn', setting: 'terminalText', way: 'up' },
  { kind: 'turn', setting: 'rest', way: 'down' },
  { kind: 'arrange', files: { open: true, width: 700 } },
  { kind: 'arrange-list', list: { width: 400 } },
  { kind: 'arrange-list', list: { width: 400, byWorkflow: true } },
  { kind: 'markdown', opens: 'read' },
  { kind: 'look', theme: { kind: 'own', id: 'evening' } },
  { kind: 'look', font: 'Hack' },
  { kind: 'look', font: null },
  { kind: 'browse', id: 'a6', folder: '/work' },
  { kind: 'unbrowse' },
];
const FROM_A_PROGRAM: readonly ProgramLetter[] = [
  {
    kind: 'desk', version: VERSION, machine: { id: 'home', name: 'Home' }, system: 'windows', windowsBuild: 26_300, folder: '/work', agents: [{ kind: 'first-agent', title: 'First Agent', mark: { letters: 'FA', ground: '#102030', ink: '#c0d0e0' }, found: true }, { kind: 'second-agent', title: 'Second Agent', found: false }],
    terminals: [{ address: HOME, name: 'x', agent: 'first-agent', works: 'Big, high', folder: '/work', state: { kind: 'waiting', about: null }, forMs: 10, begun: true, reason: { kind: 'asks', isEarlier: true, forMs: 20 }, turn: [{ who: 'Ben', forMs: 5 }], call: 1700, note: 'waits for Ben', group: 3, openedBy: 'SHOP-101', opener: 2, canGo: true, closes: 'later', mail: [{ from: 9, words: 'It is slow' }], hears: 'after-its-turn', asks: { to: 12, name: 'the test', words: 'Once more' }, owed: [{ from: 12, answer: 'failed' }, { from: 13, answer: null }] }],
    visited: [{ folder: '/work', agoMs: 20 }, { folder: '/old', agoMs: null }],
    leaving: [{ address: HOME, name: 'x', leftMs: 7000, together: 1 }],
  },
  EMPTY,
  { kind: 'answer', id: 'a1', refused: null, opened: HOME },
  { kind: 'answer', id: 'a2', refused: 'no', opened: null },
  { kind: 'screen', terminal: HOME, part: { kind: 'whole', text: 'x', size: SIZE, links: [{ words: 'the plan', address: 'docs/plan.md' }] } },
  { kind: 'screen', terminal: HOME, part: { kind: 'more', text: 'x' } },
  { kind: 'screen', terminal: HOME, part: { kind: 'size', size: SIZE } },
  { kind: 'settings', settings: { terminalText: 10, rest: 200, files: { open: true, width: 320 }, markdown: 'text', inFront: HOME, list: { width: 640 }, theme: { kind: 'own', id: 'evening' }, font: 'Hack' } },
  { kind: 'browsed', id: 'a6', folder: '/other', refused: null },
  { kind: 'browsed', id: 'a7', folder: null, refused: 'no' },
  { kind: 'trouble', words: 'The notes about a file could not be read.' },
  { kind: 'stirred', terminal: HOME },
  { kind: 'words', words: [{ terminal: HOME, words: 'Shall I move it?' }] },
  { kind: 'errands', errands: [{ folder: 'C:\\shop', what: 'push', state: 'waits', words: 'Connecting' }, { folder: 'C:\\api', what: 'pull', state: 'asks', words: '' }] },
];

describe('a letter arrives as it was written', () => {
  it.each(FROM_A_PAGE)('from a page: $kind', (letter) => {
    expect(readPageLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  });

  it.each(FROM_A_PROGRAM)('from a program: $kind', (letter) => {
    expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  });

  it.each([
    { kind: 'starting' }, { kind: 'working' }, { kind: 'waiting', about: 'permission prompt' }, { kind: 'idle' }, { kind: 'background' }, { kind: 'unclear' }, { kind: 'stopped', code: 1, why: null }, { kind: 'stopped', code: null, why: 'no such folder' },
  ] as const)('with the state $kind', (state) => {
    const letter: ProgramLetter = { ...EMPTY, terminals: [{ ...SEEN, state }] };
    expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  });
});

describe('a letter nobody can trust is not read', () => {
  const written = { v: 1, kind: 'command', id: 'a', deed: { kind: 'close', terminal: HOME } };

  it('says when the other side speaks another version', () => {
    expect(readPageLetter(JSON.stringify({ ...written, v: 2 }))).toStrictEqual({ ok: false, why: 'version' });
  });

  it.each([
    ['not JSON', '{'],
    ['not an object', '7'],
    ['nothing', 'null'],
    ['no version', JSON.stringify({ ...written, v: undefined })],
  ])('%s', (_what, text) => {
    expect(readPageLetter(text).ok).toBe(false);
    expect(readProgramLetter(text).ok).toBe(false);
  });

  it.each([
    ['an unknown kind', { ...written, kind: 'surprise' }],
    ['no id', { ...written, id: 7 }],
    ['an unknown deed', { ...written, deed: { kind: 'format', terminal: HOME } }],
    ['no terminal', { ...written, deed: { kind: 'close' } }],
    ['a number that is not one', { ...written, deed: { kind: 'close', terminal: { machine: 'home', number: 1.5 } } }],
    ['a number below nothing', { ...written, deed: { kind: 'close', terminal: { machine: 'home', number: -1 } } }],
    ['a list where one thing belongs', { ...written, deed: [] }],
    ['a word where yes or no belongs', { ...written, deed: { kind: 'restart', terminal: HOME, fresh: 'yes' } }],
    ['a number where first words belong', { ...written, deed: { kind: 'open', name: '', agent: 'a', folder: '/', words: 7 } }],
    ['room for nothing', { v: 1, kind: 'room', size: { cols: 0, rows: 40 } }],
    ['room without an end', { v: 1, kind: 'room', size: { cols: 100_000, rows: 40 } }],
    ['a letter of the other side', { v: 1, kind: 'answer', id: 'a', refused: null, opened: null }],
  ])('from a page: %s', (_what, letter) => {
    expect(readPageLetter(JSON.stringify(letter))).toStrictEqual({ ok: false, why: 'unreadable' });
  });

  it.each([
    ['a desk that does not say which program it is', { ...EMPTY, version: undefined }],
    ['a state nobody knows', { kind: 'desk', version: VERSION, machine: { id: 'h', name: 'H' }, system: 'windows', windowsBuild: null, folder: '/', agents: [], terminals: [{ ...SEEN, state: { kind: 'dreaming' } }] }],
    ['a part of a screen nobody knows', { kind: 'screen', terminal: HOME, part: { kind: 'half', text: 'x' } }],
    ['a letter of the other side', { kind: 'watch', terminal: HOME }],
  ])('from a program: %s', (_what, letter) => {
    expect(readProgramLetter(JSON.stringify({ v: 1, ...letter }))).toStrictEqual({ ok: false, why: 'unreadable' });
  });

  it.each([
    ['those a person can choose', { terminalText: 14, rest: 100 }, true],
    ['a text nobody can read', { terminalText: 9, rest: 100 }, false],
    ['a text that fills the screen', { terminalText: 33, rest: 100 }, false],
    ['a part of a pixel', { terminalText: 14.5, rest: 100 }, false],
    ['a list that is too small', { terminalText: 14, rest: 79 }, false],
    ['a list that is too large', { terminalText: 14, rest: 201 }, false],
    ['one of them alone', { terminalText: 14 }, false],
    ['Markdown that opens to be read', { terminalText: 14, rest: 100, markdown: 'read' }, true],
    ['Markdown that opens in a way nobody knows', { terminalText: 14, rest: 100, markdown: 'pretty' }, false],
    ['a terminal in front that is none', { terminalText: 14, rest: 100, inFront: 7 }, false],
  ])('settings are taken when a person can choose them: %s', (_what, settings, taken) => {
    expect(readProgramLetter(JSON.stringify({ v: 1, kind: 'settings', settings: { markdown: 'text', ...settings, files: { open: false, width: 620 } } })).ok).toBe(taken);
  });

  it.each([['read', true], ['text', true], ['pretty', false]])('a page can want the next Markdown file so: %s', (opens, taken) => {
    expect(readPageLetter(JSON.stringify({ v: 1, kind: 'markdown', opens })).ok).toBe(taken);
  });

  it.each([[319, false], [320, true], [4000, true], [4001, false], [500.5, false]])('so is the width of the files: %s', (width, taken) => {
    expect(readPageLetter(JSON.stringify({ v: 1, kind: 'arrange', files: { open: true, width } })).ok).toBe(taken);
  });

  it('a page can say that an agent need not be told any more, and it cannot answer for one', () => {
    const reads = (deed: object): boolean => readPageLetter(JSON.stringify({ v: 1, kind: 'command', id: 'a', deed: { terminal: HOME, ...deed } })).ok;
    expect([reads({ kind: 'drop-owed', from: 12 }), reads({ kind: 'drop-owed' }), reads({ kind: 'answer', answer: 'passed' })]).toStrictEqual([true, false, false]);
    // Whether one may go on writing is for the person to say. What is written is not.
    expect([reads({ kind: 'let-write', to: 12, allowed: true }), reads({ kind: 'let-write', to: 12 }), reads({ kind: 'write', to: 12, text: 'x' }), reads({ kind: 'read' })]).toStrictEqual([true, false, false, false]);
  });

  it('a step is taken for a setting there is, one way or the other, and for nothing else', () => {
    const taken = (setting: string, way: string): boolean => readPageLetter(JSON.stringify({ v: 1, kind: 'turn', setting, way })).ok;
    expect([taken('rest', 'down'), taken('terminalText', 'up'), taken('toString', 'up'), taken('rest', 'sideways')]).toStrictEqual([true, true, false, false]);
  });

  it('a field it does not know is no reason to refuse: a newer program may say more', () => {
    expect(readPageLetter(JSON.stringify({ ...written, colour: 'blue' })).ok).toBe(true);
  });
});

describe('the desk in a letter', () => {
  const desk: Desk = {
    machine: { id: 'home', name: 'Home' }, nextNumber: 2,
    terminals: [{ address: HOME, name: 'x', agent: 'first-agent', folder: '/work', state: { kind: 'working' }, since: 4000, conversation: { id: 'secret' }, places: { added: ['/secret'], found: [], dropped: [] }, written: { name: 'x', at: 7, conversation: 'secret', isKnown: true } }],
  };
  const around = { now: 9000, version: VERSION, system: 'windows' as const, windowsBuild: null, folder: '/work', agents: [] };

  it('says how long a state has lasted, because two machines may disagree about the time, and keeps the rest at home', () => {
    expect(deskLetter(desk, around).terminals).toStrictEqual([{ address: HOME, name: 'x', agent: 'first-agent', folder: '/work', state: { kind: 'working' }, forMs: 5000, begun: false, reason: null, turn: null, call: null, note: null, ...ALONE }]);
  });

  it('says in words which model was chosen for it, and nothing of one for which nobody has', () => {
    const [terminal] = desk.terminals;
    const works = { model: { id: 'big', full: 'maker-big-5', title: 'Big' }, effort: 'high', at: 7 };
    expect(deskLetter({ ...desk, terminals: desk.terminals.map((one) => ({ ...one, works })) }, around).terminals[0]?.works).toBe('Big, high');
    expect([terminal?.works, deskLetter(desk, around).terminals[0]?.works]).toStrictEqual([undefined, null]);
  });

  it('says why the person should come and since when, and what they have noted', () => {
    const [terminal] = desk.terminals;
    if (terminal === undefined) throw new Error('nobody is there');
    const reasonOf = (over: Partial<typeof terminal>): unknown => deskLetter({ ...desk, terminals: [{ ...terminal, ...over }] }, around).terminals[0]?.reason;
    expect([reasonOf({ reason: { kind: 'asks', since: 8000 } }), reasonOf({ reason: { kind: 'cut-off', since: 9500, isEarlier: true } }), reasonOf({ reason: { kind: 'unseen', since: 7000, isUrgent: true } })]).toStrictEqual([{ kind: 'asks', isEarlier: false, forMs: 1000 }, { kind: 'cut-off', isEarlier: true, forMs: 0 }, { kind: 'unseen', isUrgent: true, isEarlier: false, forMs: 2000 }]);
    expect(deskLetter({ ...desk, terminals: [{ ...terminal, note: 'waits for Ben', answered: { before: null }, isInTurn: true, restedSince: 7 }] }, around).terminals[0]).toStrictEqual({ address: HOME, name: 'x', agent: 'first-agent', folder: '/work', state: { kind: 'working' }, forMs: 5000, begun: false, reason: null, turn: null, call: null, note: 'waits for Ben', ...ALONE });
  });

  it('words that the agent has not taken yet count as a message somebody has begun, and which ones they are stays at home', () => {
    const begunWith = (firstWords: string | null): unknown => { const letter = deskLetter({ ...desk, terminals: desk.terminals.map((one) => ({ ...one, firstWords })) }, around); return [letter.terminals[0]?.begun, JSON.stringify(letter).includes('the price')]; };
    expect([begunWith('look at the price'), begunWith(null)]).toStrictEqual([[true, false], [false, false]]);
  });

  it('says whose agent may move its card on the board and has not heard so: it has asked too early what it can do', () => {
    const SHOP = laneOf('shop', '{"stages":["Plan"]}', undefined);
    const one = { address: HOME, name: 'x', agent: 'a', folder: '/', state: { kind: 'idle' }, since: 1, conversation: null, stands: { at: { workflow: 'shop', stage: 'plan' } } } as const;
    const letter = deskLetter({ machine: { id: 'home', name: 'Home' }, nextNumber: 5, terminals: [{ ...one, knowsStages: false }, { ...one, address: { ...HOME, number: 2 }, knowsStages: true }, { ...one, address: { ...HOME, number: 3 } }, { ...one, address: { ...HOME, number: 4 }, knowsStages: false, stands: { at: null } }], board: { ...NO_BOARD, lanes: [SHOP] } }, { now: 1, folder: '/', agents: [], system: 'windows', version: VERSION, windowsBuild: null });
    expect(letter.terminals.map(({ knowsBoard }) => knowsBoard)).toStrictEqual([false, undefined, undefined, undefined]);
    expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  });

  it('says what an agent has thrown away because it knows no such command, as far as that is one line for the card', () => {
    const one = { address: HOME, name: 'x', agent: 'a', folder: '/', state: { kind: 'idle' }, since: 1, conversation: null } as const;
    const letter = deskLetter({ machine: { id: 'home', name: 'Home' }, nextNumber: 5, terminals: ['/review SHOP-1', '/review\nit', `/review ${'x'.repeat(500)}`, null].map((words, place) => ({ ...one, address: { ...HOME, number: place + 1 }, unknown: words === null ? null : { words, at: 7 } })) }, { now: 1, folder: '/', agents: [], system: 'windows', version: VERSION, windowsBuild: null });
    expect(letter.terminals.map(({ unknown }) => unknown)).toStrictEqual([{ command: '/review', words: '/review SHOP-1', at: 7 }, { command: '/review', words: null, at: 7 }, { command: '/review', words: null, at: 7 }, undefined]);
    expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  });

  it('says what its agent is still to hear from the person, and what has to come before that', () => {
    const one = { address: HOME, name: 'x', agent: 'a', folder: '/', state: { kind: 'idle' }, since: 1, conversation: null } as const;
    const [text, of] = ['/review SHOP-1', 'stage' as const];
    const letter = deskLetter({ machine: { id: 'home', name: 'Home' }, nextNumber: 9, terminals: [{ toSend: { text, of } }, { toSend: { text, of, end: 'asked' as const } }, { toSend: { text, of, end: 'asked' as const, isLeaving: true as const } }, { toSend: { text, of: 'file' as const, refused: 'No line.' } }, { toSend: null }].map((more, place) => ({ ...one, address: { ...HOME, number: place + 1 }, ...more })) }, { now: 1, folder: '/', agents: [], system: 'windows', version: VERSION, windowsBuild: null });
    expect(letter.terminals.map(({ toSend }) => toSend)).toStrictEqual([{ words: text, of, waitsFor: null }, { words: text, of, waitsFor: 'asked' }, { words: text, of, waitsFor: null }, { words: text, of: 'file', waitsFor: 'not-taken', refused: 'No line.' }, undefined]);
    expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  });

  it('says who stands together, which agent has opened a terminal by the name its own had then, and who can go because the work is done', () => {
    const [one] = desk.terminals;
    if (one === undefined) throw new Error('nobody is there');
    const terminals = [{ ...one, group: 1 }, { ...one, address: { ...HOME, number: 7 }, state: { kind: 'idle' } as const, group: 1, isDone: true, origin: { by: 'agent', number: 1, name: 'the shop' } as const }, { ...one, address: { ...HOME, number: 8 }, group: 1, origin: { by: 'person' } as const }];
    expect(deskLetter({ ...desk, terminals }, around).terminals.map(({ group, openedBy, opener, canGo }) => ({ group, openedBy, opener, canGo }))).toStrictEqual([{ group: 1, openedBy: null, opener: null, canGo: false }, { group: 1, openedBy: 'the shop', opener: 1, canGo: true }, { group: 1, openedBy: null, opener: null, canGo: false }]);
  });

  it('says of a terminal that is gone which agent has closed it, and whether it can come back', () => {
    const [one] = desk.terminals;
    if (one === undefined) throw new Error('nobody is there');
    const leaving = [{ terminal: one, below: [], since: 8000 }, { terminal: { ...one, closedBy: 'the shop' }, below: [], since: 8000, isOver: true }];
    expect(deskLetter({ ...desk, leaving }, around).leaving.map(({ by, isOver }) => [by, isOver])).toStrictEqual([[undefined, undefined], ['the shop', true]]);
  });

  it('says what an agent is still to hear of those it has opened', () => {
    const owed = [{ from: 12, answer: 'failed' }, { from: 13, answer: null }];
    expect(deskLetter({ ...desk, terminals: desk.terminals.flatMap((one) => [one, { ...one, owed }]) }, around).terminals.map((one) => [one.owed, one.hears])).toStrictEqual([[[], null], [owed, 'after-its-turn']]);
  });

  it('says who has written to an agent and was not told of yet, with how that begins, and that it closes by itself', () => {
    const mail = [{ from: 12, text: 'It is slow' }, { from: 13, text: 'read already', isTold: true as const }, { from: 12, text: 'x'.repeat(400) }];
    const [plain, other] = deskLetter({ ...desk, terminals: desk.terminals.flatMap((one) => [one, { ...one, mail, closes: 'answered' as const }]) }, around).terminals;
    expect([[plain?.mail, plain?.closes], [other?.mail, other?.closes]]).toStrictEqual([[[], null], [[{ from: 12, words: 'It is slow' }, { from: 12, words: `${'x'.repeat(300)}\u2026` }], 'later']]);
    // With a note of the person it stays.
    expect(deskLetter({ ...desk, terminals: desk.terminals.map((one) => ({ ...one, closes: 'answered' as const, note: 'look at this' })) }, around).terminals[0]?.closes).toBeNull();
  });

  it('says what was brought to an agent in the turn that is under way, with how that begins. The next one waits for the end of a step there, and at rest for nothing', () => {
    const [one] = desk.terminals;
    if (one === undefined) throw new Error('nobody is there');
    const other = { ...one, address: { ...HOME, number: 12 }, name: 'the review' };
    const heard = { ...one, isReached: true, isInTurn: true, brought: { from: 12, text: 'x'.repeat(400), since: 3 }, mail: [{ from: 12, text: 'And this' }] };
    const letter = deskLetter({ ...desk, terminals: [heard, other] }, around);
    expect([letter.terminals[0]?.brought, letter.terminals[0]?.hears, letter.terminals[0]?.mail]).toStrictEqual([{ name: 'the review', words: `${'x'.repeat(300)}\u2026` }, 'in-its-turn', [{ from: 12, words: 'And this' }]]);
    expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
    expect(deskLetter({ ...desk, terminals: [{ ...heard, state: { kind: 'idle' }, isDone: true }, other] }, around).terminals[0]?.hears).toBeNull();
  });

  it('says that an agent would go on writing to another one, as the reason to come, as long as that one is there', () => {
    const [one] = desk.terminals;
    if (one === undefined) throw new Error('nobody is there');
    const asking = { ...one, state: { kind: 'idle' } as const, reason: { kind: 'unseen', since: 8900 } as const, held: [{ to: 7, text: 'Once more', since: 8000 }] };
    const view = (...others: readonly (typeof one)[]): unknown => { const [first] = deskLetter({ ...desk, terminals: [asking, ...others] }, around).terminals; return [first?.reason?.kind, first?.reason?.forMs, first?.call, first?.asks]; };
    expect([view({ ...one, address: { ...HOME, number: 7 } }), view()]).toStrictEqual([['writes-on', 1000, 8000, { to: 7, name: one.name, words: 'Once more' }], ['unseen', 100, 8900, null]]);
  });

  it('tells one call from the next: by the time it has begun, on whichever clock', () => {
    const [terminal] = desk.terminals;
    if (terminal === undefined) throw new Error('nobody is there');
    const callOf = (over: Partial<typeof terminal>): unknown => deskLetter({ ...desk, terminals: [{ ...terminal, reason: { kind: 'asks', since: 8000 }, ...over }] }, around).terminals[0]?.call;
    expect([callOf({ state: { kind: 'idle' } }), callOf({ state: { kind: 'waiting', about: null } }), callOf({})]).toStrictEqual([8000, 4000, null]);
  });

  it('never says that a state began in the future', () => {
    expect(deskLetter(desk, { ...around, now: 1000 }).terminals[0]?.forMs).toBe(0);
  });

  it('says where terminals were started and how long ago', () => {
    const visited = [{ folder: '/api', at: 8000 }, { folder: '/late', at: 9500 }, { folder: '/old', at: null }];
    expect(deskLetter({ ...desk, visited }, around).visited).toStrictEqual([{ folder: '/api', agoMs: 1000 }, { folder: '/late', agoMs: 0 }, { folder: '/old', agoMs: null }]);
    expect(deskLetter(desk, around).visited).toStrictEqual([{ folder: '/work', agoMs: null }]);
  });

  it('says who can still be brought back, and for how long', () => {
    const [terminal] = desk.terminals;
    if (terminal === undefined) throw new Error('nobody is there');
    const leaving = [{ terminal, below: [], since: 2000 }];
    expect(deskLetter({ ...desk, terminals: [], leaving }, around).leaving).toStrictEqual([{ address: HOME, name: 'x', leftMs: 3000 }]);
    expect(deskLetter({ ...desk, terminals: [], leaving: [{ terminal, below: [], since: 2000, together: 1 }] }, around).leaving[0]?.together).toBe(1);
    expect(deskLetter({ ...desk, terminals: [], leaving }, { ...around, now: 99_000 }).leaving[0]?.leftMs).toBe(0);
  });

  it('carries what the page needs to open another terminal', () => {
    const agents = [{ kind: 'first-agent', title: 'First Agent', found: false }];
    expect(deskLetter(desk, { ...around, agents, windowsBuild: 26_300 })).toMatchObject({ kind: 'desk', machine: { id: 'home', name: 'Home' }, folder: '/work', agents, windowsBuild: 26_300 });
  });
});
