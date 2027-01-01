import type { Desk, Terminal, TerminalState } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Settled } from './settled';

const NOW = 1_000_000;
beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
afterEach(() => { vi.useRealTimers(); });

const WORKS: Partial<Terminal> = { state: { kind: 'working' }, isInTurn: true };
const over = (kind: 'stopped' | 'unclear'): Partial<Terminal> => ({ state: (kind === 'stopped' ? { kind, code: 1, why: null } : { kind }) satisfies TerminalState, isInTurn: false });
const deskOf = (...terminals: readonly Partial<Terminal>[]): Desk => ({
  machine: { id: 'home', name: 'Home' }, nextNumber: 9,
  terminals: terminals.map((one, place) => ({ address: { machine: 'home', number: place + 1 }, name: 'task', agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: Date.now(), conversation: null, ...one })),
});
/** Tells what was written down the last time. */
function keeping(first: Desk): { readonly settled: Settled; readonly last: () => readonly (readonly [string, string, number])[]; readonly count: () => number } {
  const written: Desk[] = [];
  const settled = new Settled(first, (desk) => { written.push(desk); });
  return { settled, last: () => (written.at(-1)?.terminals ?? []).map(({ name, state, since }) => [name, state.kind, since]), count: () => written.length };
}
const seconds = (count: number): void => { vi.advanceTimersByTime(count * 1000); };

it.each(['stopped', 'unclear'] as const)('an agent that is %s is written down when that has lasted for ten seconds. Until then it is as it was before', (kind) => {
  const { settled, last } = keeping(deskOf(WORKS));
  settled.write(deskOf(WORKS));
  seconds(5);
  settled.write(deskOf({ ...over(kind), name: 'other' }));
  expect(last()).toStrictEqual([['other', 'working', NOW]]);
  seconds(9);
  expect(last()).toStrictEqual([['other', 'working', NOW]]);
  seconds(1);
  expect(last()).toStrictEqual([['other', kind, NOW + 5000]]);
});

it('when everything ends within that time the last thing written down is how it was', () => {
  const { settled, last, count } = keeping(deskOf(WORKS, {}));
  settled.write(deskOf(over('stopped'), over('unclear')));
  settled.write(deskOf(over('stopped'), over('stopped')));
  settled.end();
  const before = count();
  seconds(60);
  expect([last(), count()]).toStrictEqual([[['task', 'working', NOW], ['task', 'idle', NOW]], before]);
});

it('the end of everything moves no card: whoever has gone after one of the others, because they end one after the other, is written down where they were', () => {
  const spot = (stage: string): NonNullable<Terminal['stands']> => ({ at: { workflow: 'shop', stage } });
  const written: Desk[] = [];
  const settled = new Settled(deskOf({ stands: spot('review') }, WORKS), (desk) => { written.push(desk); });
  const places = (): readonly (string | undefined)[] => [written.at(-1)?.terminals[0]?.stands?.at?.stage];
  const followed: Partial<Terminal> = { stands: spot('test'), movedFrom: spot('review'), hasFollowed: true };
  settled.write(deskOf(followed, over('stopped')));
  const meanwhile = places();
  seconds(10);
  // That one has only ended by itself, so the other one has really moved.
  expect([meanwhile, places()]).toStrictEqual([['review'], ['test']]);
  // What the person does meanwhile counts at once.
  settled.write(deskOf({ stands: spot('plan'), movedFrom: null, hasFollowed: true }, over('stopped')));
  expect(places()).toStrictEqual(['plan']);
});

it('a card that has gone after one of the others long ago stands where it is, and what is said there while another one ends counts at once', () => {
  const at = { workflow: 'shop', stage: 'test' };
  const followed: Partial<Terminal> = { movedFrom: { at: { workflow: 'shop', stage: 'code' } }, hasFollowed: true };
  const written: Desk[] = [];
  const settled = new Settled(deskOf({ ...followed, stands: { at, mayGo: true } }, WORKS), (desk) => { written.push(desk); });
  // Its agent has heard that it may go on, and would hear it once more the next day.
  settled.write(deskOf({ ...followed, stands: { at } }, over('stopped')));
  settled.write(deskOf({ hasFollowed: true, stands: { at, awaits: [{ who: 'PM', since: NOW }] } }, over('stopped')));
  settled.end();
  expect(written.map(({ terminals }) => terminals[0]?.stands)).toStrictEqual([{ at }, { at, awaits: [{ who: 'PM', since: NOW }] }]);
});

it('whoever is there for the first time is written down as they are, and whoever is gone is gone at once', () => {
  const { settled, last } = keeping(deskOf({}));
  settled.write(deskOf({}, over('stopped')));
  expect(last()).toStrictEqual([['task', 'idle', NOW], ['task', 'stopped', NOW]]);
  settled.write(deskOf());
  expect(last()).toStrictEqual([]);
});

it('one that has ended long ago is no news', () => {
  const { settled, last, count } = keeping(deskOf({ ...over('stopped'), since: 5 }));
  settled.write(deskOf({ ...over('stopped'), since: 5 }));
  seconds(60);
  expect([last(), count()]).toStrictEqual([[['task', 'stopped', 5]], 1]);
});
