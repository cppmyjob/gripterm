import type { Agent, Author, Desk } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SILENT } from '../testing/silent';
import { DeskKeeper } from './desk-keeper';

const HERE: Author = { kind: 'person', at: 'here' };
const terminal = { machine: 'home', number: 1 };
const AGENT: Agent = { kind: 'first', title: 'First', command: 'first', launch: async () => await Promise.resolve({ refused: 'not used here' }), ...SILENT };
const EMPTY: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 1, terminals: [] };

let did: string[] = [];
let saved: Desk[] = [];
/** What was noted on the terminals as the page has seen them, one desk after the other. */
let shown: (string | null)[] = [];
const kept = new Map<string, string | null>();
/** Looking for a program takes time. A test may hold it here. */
let looking = Promise.resolve();
let keeper: DeskKeeper;
const nothing = (): void => undefined;
beforeEach(async () => {
  vi.useFakeTimers();
  [did, saved, shown, looking] = [[], [], [], Promise.resolve()];
  kept.clear();
  keeper = new DeskKeeper(EMPTY, {
    keepWorkflows: () => null, isLost: () => false,
    agents: [AGENT],
    prepare: async () => { await looking; return { program: { file: 'x', args: [], folder: '/', env: {} }, ask: async () => await Promise.resolve(null), reads: SILENT, hasWords: false, hasDoor: false, works: null, launch: { args: [], env: {}, conversation: null, follow: () => nothing } }; },
    cannotStart: async () => await Promise.resolve(null),
    place: () => ({ isInUse: false, quietMs: Infinity, run: () => { did.push('run'); }, close: () => { did.push('close'); }, look: async () => await Promise.resolve({ rows: [], written: [], cursor: null }), type: nothing, paste: nothing, resize: nothing, watch: nothing, unwatch: nothing, seen: nothing }),
    conversations: { keep: ({ agent, conversation, note }) => { kept.set(`${agent} ${conversation}`, note); }, notesOf: (agent) => (conversation) => kept.get(`${agent} ${conversation}`) ?? null },
    save: (desk) => { saved.push(desk); },
    changed: ({ terminals }) => { shown.push(...terminals.map(({ note = null }) => note)); },
  });
  await Promise.resolve();
});
afterEach(() => { vi.useRealTimers(); });

const open = async (): Promise<void> => {
  await keeper.command(HERE, { kind: 'open', name: 'shop', agent: 'first', folder: '/' });
  await vi.advanceTimersByTimeAsync(1);
};

it('one that is let go ends ten seconds later, and not when it was brought back meanwhile', async () => {
  await open();
  const seen: unknown[] = [];
  for (const [kind, ms] of [['let-go', 9000], ['bring-back', 20_000], ['let-go', 9999], [null, 1]] as const) {
    if (kind !== null) await keeper.command(HERE, { kind, terminal });
    await vi.advanceTimersByTimeAsync(ms);
    seen.push([keeper.desk.terminals.length, keeper.desk.leaving?.length, did.join(' ')]);
  }
  expect(seen).toStrictEqual([[0, 1, 'run'], [1, 0, 'run'], [0, 1, 'run'], [0, 0, 'run close']]);
});

it('one that is let go while its program is being looked for has it when it comes back', async () => {
  let found = nothing;
  looking = new Promise((resolve) => { found = resolve; });
  await open();
  await keeper.command(HERE, { kind: 'let-go', terminal });
  found();
  await vi.advanceTimersByTimeAsync(1);
  await keeper.command(HERE, { kind: 'bring-back', terminal });
  expect([did, keeper.desk.terminals.length]).toStrictEqual([['run'], 1]);
});

it('the note of one that is closed waits with its conversation, and is there at once when that is opened again', async () => {
  const talk = { kind: 'open', name: '', agent: 'first', folder: '/', conversation: { id: 'c1', called: 'shop' } } as const;
  await keeper.command(HERE, talk);
  await keeper.command(HERE, { kind: 'note', terminal, note: 'waits for Ben' });
  await keeper.command(HERE, { kind: 'let-go', terminal });
  expect([...kept]).toStrictEqual([['first c1', 'waits for Ben']]);
  await vi.advanceTimersByTimeAsync(20_000);
  shown = [];
  await keeper.command(HERE, talk);
  expect([...new Set(shown)]).toStrictEqual(['waits for Ben']);
});

it('one that is leaving when the window is closed ends with the others and is not remembered', async () => {
  await open();
  await keeper.command(HERE, { kind: 'let-go', terminal });
  keeper.close();
  await vi.advanceTimersByTimeAsync(20_000);
  expect([did, saved.at(-1)?.terminals]).toStrictEqual([['run', 'close'], []]);
});
