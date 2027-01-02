import type { Agent, Desk } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FORGETS, SILENT } from '../testing/silent';
import { DeskKeeper } from './desk-keeper';

const OPENER = { machine: 'home', number: 1 };
const nothing = (): void => undefined;
let did: string[] = [];
let line = '';
const AGENT: Agent = { kind: 'first', title: 'First', command: 'first', launch: async () => await Promise.resolve({ refused: 'not used here' }), ...SILENT, line: () => line };
/** It is to hear of the terminal it has opened, and its screen was scrolled up ten seconds ago. */
const WAITS: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 3, terminals: [{ address: OPENER, name: 'shop', agent: 'first', folder: '/', state: { kind: 'idle' }, since: 0, conversation: null, isDone: true, owed: [{ from: 2, answer: 'passed' }] }] };
const keep = (desk = WAITS): DeskKeeper => new DeskKeeper(desk, {
  keepWorkflows: () => null, isLost: () => false,
  agents: [AGENT], conversations: FORGETS, save: nothing, changed: nothing,
  prepare: async () => await Promise.resolve({ refused: 'not used here' }), cannotStart: async () => await Promise.resolve(null),
  place: () => ({ called: () => undefined, isInUse: false, quietMs: 10_000, close: nothing, look: async () => await Promise.resolve({ rows: [], written: [], cursor: null }), paste: (text) => { did.push(text); line = text; }, resize: nothing, run: nothing, seen: nothing, type: () => { line = ''; }, unwatch: nothing, watch: nothing }),
});
beforeEach(() => { vi.useFakeTimers(); [did, line] = [[], '']; });
afterEach(() => { vi.useRealTimers(); });

it('that an agent may go on it hears at once, also when the person reads further up: they have only just said so', async () => {
  const [one] = WAITS.terminals;
  const keeper = keep({ ...WAITS, terminals: one === undefined ? [] : [{ ...one, owed: [], stands: { at: { workflow: 'shop', stage: 'pr' }, mayGo: true } }] });
  keeper.view('page', OPENER);
  await keeper.command({ kind: 'person', at: 'here' }, { kind: 'note', terminal: OPENER, note: 'release' });
  await vi.advanceTimersByTimeAsync(2000);
  expect([did, keeper.desk.terminals[0]?.stands]).toStrictEqual([['Gripterm, not the person: the person lets you go on to the stage you have asked for.'], { at: { workflow: 'shop', stage: 'pr' } }]);
  keeper.close();
});

it('whoever reads further up in the terminal of an opener is not taken to its end. That is told when they look elsewhere', async () => {
  const keeper = keep();
  keeper.view('page', OPENER);
  await keeper.command({ kind: 'person', at: 'here' }, { kind: 'note', terminal: OPENER, note: 'release' });
  await vi.advanceTimersByTimeAsync(2000);
  expect(did).toStrictEqual([]);
  keeper.view('page', { machine: 'home', number: 2 });
  await vi.advanceTimersByTimeAsync(2000);
  expect(did).toStrictEqual([expect.stringContaining('answered: passed')]);
  keeper.close();
});
