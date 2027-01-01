import { type Desk, type Lane, type Terminal, laneOf, withLanes } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { boardChanges } from './board-changes';
import { Workflows } from './workflows';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const SHOP = laneOf('shop', '{"stages":["Plan"]}', undefined);

it('the files are looked at again and again, and after the end nobody hears of them', async () => {
  const [look, tell] = [vi.fn(async (): Promise<readonly Lane[]> => await Promise.resolve([SHOP])), vi.fn()];
  const workflows = new Workflows({ look }, tell);
  workflows.begin();
  // Two seconds are the longest somebody waits for what they have written.
  await vi.advanceTimersByTimeAsync(1999);
  expect(tell.mock.calls).toStrictEqual([[[SHOP]]]);
  await vi.advanceTimersByTimeAsync(1999);
  expect(tell).toHaveBeenCalledTimes(2);
  workflows.end();
  await vi.advanceTimersByTimeAsync(10_000);
  expect([look.mock.calls.length, vi.getTimerCount()]).toStrictEqual([2, 0]);
});

it('whoever ends in the middle of a look hears nothing of it', async () => {
  const tell = vi.fn();
  const looks = Promise.withResolvers<readonly Lane[]>();
  const workflows = new Workflows({ look: async () => await looks.promise }, tell);
  workflows.begin();
  await vi.advanceTimersByTimeAsync(1999);
  workflows.end();
  looks.resolve([SHOP]);
  await vi.advanceTimersByTimeAsync(1);
  expect([tell.mock.calls.length, vi.getTimerCount()]).toStrictEqual([0, 0]);
});

it('somebody may not want to wait for the next look, and there is one after it all the same', async () => {
  const [look, tell] = [vi.fn(async (): Promise<readonly Lane[]> => await Promise.resolve([SHOP])), vi.fn()];
  const workflows = new Workflows({ look }, tell);
  workflows.begin();
  workflows.lookNow();
  await vi.advanceTimersByTimeAsync(1);
  expect([tell.mock.calls, vi.getTimerCount()]).toStrictEqual([[[[SHOP]]], 1]);
  workflows.end();
});

it('the board is news when nobody can have a card back any more where it was: the person has written to its agent', () => {
  const stands = { at: { workflow: 'shop', stage: 'plan' } };
  const terminal: Terminal = { address: { machine: 'home', number: 1 }, name: 'x', agent: 'first', folder: '/', state: { kind: 'idle' }, since: 1, conversation: null, stands };
  const desk = (over: Partial<Terminal>): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [{ ...terminal, ...over }] });
  const isOther = boardChanges();
  const from = { at: null };
  expect([desk({}), desk({ movedFrom: null }), desk({ movedFrom: from }), desk({ movedFrom: from, since: 2 }), desk({ movedFrom: null })].map(isOther)).toStrictEqual([true, false, true, false, true]);
});

it('the board is news when a workflow or a place is another one, and not with every breath of an agent', () => {
  const terminal: Terminal = { address: { machine: 'home', number: 1 }, name: 'x', agent: 'first', folder: '/', state: { kind: 'idle' }, since: 1, conversation: null };
  const desk: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [terminal] };
  const isOther = boardChanges();
  const laid = withLanes(desk, [SHOP]);
  const working: Desk = { ...laid, terminals: [{ ...terminal, state: { kind: 'working' }, name: 'y' }] };
  const placed: Desk = { ...working, terminals: [{ ...terminal, stands: { at: { workflow: 'shop', stage: 'plan' } } }] };
  expect([desk, { ...desk }, laid, working, placed, { ...placed, terminals: placed.terminals.map((one) => ({ ...one, since: 7 })) }, { ...placed, terminals: [] }].map(isOther)).toStrictEqual([true, false, true, false, true, false, true]);
});
