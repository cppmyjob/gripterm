import type { Agent, Author, Desk } from '@gripterm/core';
import { beforeEach, expect, it } from 'vitest';
import { SILENT } from '../testing/silent';
import { DeskKeeper, type PlaceHears } from './desk-keeper';

const HERE: Author = { kind: 'person', at: 'here' };
const terminal = { machine: 'home', number: 1 };
/** Whether the end of its last answer is to be seen. */
let isInSight = true;
const AGENT: Agent = { kind: 'first', title: 'First', command: 'first', launch: async () => await Promise.resolve({ refused: 'not used here' }), ...SILENT, said: () => (isInSight ? { kind: 'nothing' } : null) };
const EMPTY: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 1, terminals: [] };

let saved: Desk[] = [];
/** The last words that went to the page. */
let told: (readonly string[])[] = [];
let place: PlaceHears;
let keeper: DeskKeeper;
const nothing = (): void => undefined;
const words = (): readonly string[] => keeper.words.map((one) => one.words);

beforeEach(async () => {
  [saved, told, isInSight] = [[], [], true];
  keeper = new DeskKeeper(EMPTY, {
    agents: [AGENT],
    prepare: async () => await Promise.resolve({ program: { file: 'x', args: [], folder: '/', env: {} }, ask: async () => await Promise.resolve(null), reads: SILENT, hasWords: false, hasDoor: false, launch: { args: [], env: {}, conversation: null, follow: () => nothing } }),
    cannotStart: async () => await Promise.resolve(null),
    place: (_size, hears) => { place = hears; return { isInUse: false, run: nothing, close: nothing, look: async () => await Promise.resolve({ rows: [], written: [], cursor: null }), type: nothing, paste: nothing, resize: nothing, watch: nothing, unwatch: nothing, seen: nothing }; },
    save: (desk) => { saved.push(desk); },
    changed: (_desk, all) => { told.push(all.map((one) => one.words)); },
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
  expect([words(), keeper.desk.terminals[0]?.reason]).toStrictEqual([[], { kind: 'unseen', since: 9 }]);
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

it('the person has looked when they have seen how it ends, and not when the screen is scrolled up', async () => {
  place.learn({ kind: 'turn-over', how: 'words', at: 7 }, 'It is done.');
  const reasonAfterALook = async (): Promise<string | undefined> => { await keeper.command(HERE, { kind: 'look', terminal }); return keeper.desk.terminals[0]?.reason?.kind; };
  isInSight = false;
  expect(await reasonAfterALook()).toBe('unseen');
  isInSight = true;
  expect(await reasonAfterALook()).toBeUndefined();
});
