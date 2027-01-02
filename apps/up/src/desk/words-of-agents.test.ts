import type { Agent, Author, Desk } from '@gripterm/core';
import { beforeEach, expect, it } from 'vitest';
import { FORGETS, SILENT } from '../testing/silent';
import { DeskKeeper, type PlaceHears } from './desk-keeper';

const HERE: Author = { kind: 'person', at: 'here' };
const terminal = { machine: 'home', number: 1 };
const AGENT: Agent = { kind: 'first', title: 'First', command: 'first', launch: async () => await Promise.resolve({ refused: 'not used here' }), ...SILENT };
const EMPTY: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 1, terminals: [] };

let saved: Desk[] = [];
/** The last words that went to the page. */
let told: (readonly string[])[] = [];
/** Why the person should come, each time the desk was shown to the page. */
let reasons: (string | undefined)[] = [];
let place: PlaceHears;
let keeper: DeskKeeper;
const nothing = (): void => undefined;
const words = (): readonly string[] => keeper.words.map((one) => one.words);

beforeEach(async () => {
  [saved, told, reasons] = [[], [], []];
  keeper = new DeskKeeper(EMPTY, {
    keepWorkflows: () => null, isLost: () => false,
    agents: [AGENT],
    prepare: async () => await Promise.resolve({ program: { file: 'x', args: [], folder: '/', env: {} }, ask: async () => await Promise.resolve(null), reads: SILENT, hasWords: false, hasDoor: false, works: null, launch: { args: [], env: {}, conversation: null, follow: () => nothing } }),
    cannotStart: async () => await Promise.resolve(null),
    place: (_size, hears) => { place = hears; return { called: () => undefined, isInUse: false, quietMs: Infinity, run: nothing, close: nothing, look: async () => await Promise.resolve({ rows: [], written: [], cursor: null }), type: nothing, paste: nothing, resize: nothing, watch: nothing, unwatch: nothing, seen: nothing }; },
    conversations: FORGETS,
    save: (desk) => { saved.push(desk); },
    changed: (desk, all) => { reasons.push(desk.terminals[0]?.reason?.kind); told.push(all.map((one) => one.words)); },
  });
  await keeper.command(HERE, { kind: 'open', name: 'shop', agent: 'first', folder: '/' });
  for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  place.learn({ kind: 'state', state: { kind: 'idle' } });
});

it('the last words of an agent go to the page with the reason they have given, and nowhere else', () => {
  place.learn({ kind: 'turn-over', how: 'question', at: 7 }, 'Shall I move it?');
  expect([words(), told.at(-1)]).toStrictEqual([['Shall I move it?'], ['Shall I move it?']]);
  expect(JSON.stringify(saved)).not.toContain('Shall I');
  place.learn({ kind: 'turn-over', how: 'words', at: 8 }, 'It is done.');
  expect(words()).toStrictEqual(['Shall I move it?']);
  place.learn({ kind: 'answered' });
  place.learn({ kind: 'turn-over', how: 'nothing', at: 9 });
  expect([words(), keeper.desk.terminals[0]?.reason]).toStrictEqual([[], { kind: 'unseen', since: 9, isUrgent: true }]);
});

it('while it waits its question stands there, and with the terminal all of it is forgotten', async () => {
  place.learn({ kind: 'state', state: { kind: 'waiting', about: null } });
  place.asks('npm run build');
  expect([words(), told.at(-1)]).toStrictEqual([['npm run build'], ['npm run build']]);
  await keeper.command(HERE, { kind: 'close', terminal });
  expect(words()).toStrictEqual([]);
});

it('what it has asked is gone with its program, also when the next one asks something nobody can read', async () => {
  const waits = { kind: 'state', state: { kind: 'waiting', about: null } } as const;
  place.learn(waits);
  place.asks('git push');
  place.learn({ kind: 'ended', code: 1, why: null });
  await keeper.command(HERE, { kind: 'restart', terminal, fresh: false });
  place.learn(waits);
  expect([keeper.desk.terminals[0]?.state.kind, words()]).toStrictEqual(['waiting', []]);
});

it('an end that nobody could see, because the screen is scrolled up, was not seen when the person goes. What is drawn of it later goes to the page too', () => {
  const reason = (): string | undefined => keeper.desk.terminals[0]?.reason?.kind;
  keeper.view('page', terminal);
  place.learn({ kind: 'turn-over', how: 'nothing', at: 7, isHidden: true });
  expect(reason()).toBeUndefined();
  keeper.view('page', null);
  expect(reason()).toBe('unseen');
  place.learn({ kind: 'turn-over', how: 'silent', at: 7 }, 'API Error: 529');
  expect(told.at(-1)).toStrictEqual(['API Error: 529']);
  keeper.view('page', terminal);
  expect(reason()).toBeUndefined();
});

it('what the person has before them they have seen, also when it is scrolled up: from the moment they come until they go, on whichever page', () => {
  const ends = (at: number): string | undefined => { place.learn({ kind: 'turn-over', how: 'words', at }, 'It is done.'); return keeper.desk.terminals[0]?.reason?.kind; };
  expect(ends(7)).toBe('unseen');
  reasons = [];
  keeper.view('page', terminal);
  expect([ends(8), words()]).toStrictEqual([undefined, []]);
  // Not even for a moment the page hears that it was not seen: its row would jump.
  expect(reasons).not.toContain('unseen');
  keeper.view('other', null);
  expect(ends(9)).toBeUndefined();
  keeper.view('page', null);
  expect(ends(10)).toBe('unseen');
  keeper.view('page', terminal);
  keeper.leave('page');
  expect(ends(11)).toBe('unseen');
});
