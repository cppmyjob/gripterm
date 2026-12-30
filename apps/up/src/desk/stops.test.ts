import { type Desk, type News, type Terminal, inVain, learn } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Stops } from './stops';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const terminal = (number: number, over: Partial<Terminal>): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/', state: { kind: 'idle' }, since: 1, conversation: null, ...over });
const DONE: Terminal = terminal(12, { group: 1, origin: { by: 'agent', number: 1, name: 'task 1' }, expects: ['passed'], isDone: true });

/** The first terminal waits for the second one, which has done its work and has not answered. */
function world(): { readonly hear: (news: News) => void; readonly owed: () => readonly unknown[]; readonly stops: Stops } {
  let desk: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 20, terminals: [terminal(1, { group: 1 }), DONE] };
  const stops = new Stops(inVain, (address) => { desk = learn(desk, address, { kind: 'in-vain' }, 9); stops.look(desk); });
  stops.look(desk);
  return { stops, owed: () => desk.terminals[0]?.owed ?? [], hear: (news) => { desk = learn(desk, at(12), news, 5); stops.look(desk); } };
}
const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };

it('one that has stopped without the answer somebody waits for has done so when it still looks so after five seconds. That is told once', async () => {
  const { owed } = world();
  await seconds(4.9);
  expect(owed()).toStrictEqual([]);
  await seconds(0.2);
  expect(owed()).toStrictEqual([{ from: 12, answer: null }]);
  await seconds(20);
  expect(owed()).toHaveLength(1);
});

it('one that goes on meanwhile has not, and its seconds begin anew the next time', async () => {
  const { owed, hear } = world();
  await seconds(4);
  hear({ kind: 'state', state: { kind: 'working' } });
  await seconds(20);
  hear({ kind: 'state', state: { kind: 'idle' } });
  hear({ kind: 'turn-over', how: 'words', at: 7 });
  await seconds(4);
  expect(owed()).toStrictEqual([]);
  await seconds(2);
  expect(owed()).toHaveLength(1);
});

it('when the window is closed nobody counts them any more', async () => {
  const { owed, stops } = world();
  stops.stop();
  await seconds(20);
  expect(owed()).toStrictEqual([]);
});
