import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LineReader } from './line-reader';

let line: string | null = '';
let looks = 0;
let told: boolean[] = [];
let reader = new LineReader(async () => await Promise.resolve(null), () => undefined);
beforeEach(() => {
  vi.useFakeTimers();
  [line, looks, told] = ['', 0, []];
  reader = new LineReader(async () => { looks += 1; return await Promise.resolve(line); }, (isBegun) => { told.push(isBegun); });
});
afterEach(() => { vi.useRealTimers(); });
const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };

it('tells that something is begun a moment after it stands there, and once for all that comes in that moment', async () => {
  line = 'fix the';
  for (let sign = 0; sign < 5; sign += 1) { reader.typed(); reader.moved(); }
  await pass(499);
  expect(looks).toBe(0);
  await pass(1);
  expect([looks, told]).toStrictEqual([1, [true]]);
});

it('an agent may take a while to show it, and it may stand there for hours before it is sent', async () => {
  reader.typed();
  await pass(2000);
  line = 'fix';
  reader.moved();
  await pass(3_600_000);
  line = '';
  reader.moved();
  await pass(500);
  expect(told).toStrictEqual([false, true, false]);
});

it('after Enter the line is empty until the next key. What looks like words in it is an answer that is only half drawn', async () => {
  line = 'fix';
  reader.typed();
  await pass(500);
  // The agent may take a while to take them away.
  reader.sent();
  await pass(500);
  for (const seen of ['', 'fix']) { line = seen; reader.moved(); await pass(500); }
  expect(told).toStrictEqual([true, false, false]);
  line = 'and';
  reader.typed();
  await pass(500);
  expect(told).toStrictEqual([true, false, false, true]);
});

it('with Enter it is sent at once, also while the agent still shows it. When it stands there for longer Enter has sent nothing', async () => {
  line = 'fix';
  reader.typed();
  await pass(500);
  reader.sent();
  await pass(0);
  expect(told).toStrictEqual([true, false]);
  await pass(2900);
  expect(told).toStrictEqual([true, false]);
  await pass(200);
  expect(told.at(-1)).toBe(true);
});

it('Enter at a question that lies over the line sends nothing of what is begun there', async () => {
  line = 'fix';
  reader.typed();
  await pass(500);
  line = null;
  reader.sent();
  await pass(1000);
  line = 'fix';
  reader.moved();
  await pass(60_000);
  expect(told.filter((isBegun) => !isBegun)).toStrictEqual([]);
});

it('what was sent before the agent was there may stand in its line all the same', async () => {
  line = null;
  reader.sent();
  await pass(4000);
  line = 'fix';
  await pass(1000);
  expect([...new Set(told)]).toStrictEqual([true]);
});

it.each([['hidden', null], ['taken for older words', 'fix']])('a line that is %s after Enter is looked at again soon, and not for ever', async (_how, seen) => {
  line = 'fix';
  reader.typed();
  await pass(500);
  line = seen;
  reader.sent();
  await pass(600);
  line = '';
  await pass(100);
  expect(told.at(-1)).toBe(false);
  line = 'and';
  reader.typed();
  await pass(500);
  line = seen;
  reader.sent();
  await pass(3_600_000);
  expect(looks).toBeLessThan(120);
});

it('when the program ends while somebody looks, nothing is told and nobody looks again', async () => {
  const last: LineReader = new LineReader(async () => { looks += 1; last.stop(); return await Promise.resolve('fix'); }, (isBegun) => { told.push(isBegun); });
  last.sent();
  await pass(60_000);
  expect([looks, told]).toStrictEqual([1, []]);
});

it('a move of the screen while somebody looks brings no other look after Enter', async () => {
  const busy: LineReader = new LineReader(async () => { looks += 1; busy.moved(); return await Promise.resolve(line); }, (isBegun) => { told.push(isBegun); });
  line = 'fix';
  busy.typed();
  await pass(500);
  line = '';
  busy.sent();
  await pass(500);
  line = 'fix';
  await pass(60_000);
  expect(told).toStrictEqual([true, false, false]);
});

it('where nobody writes nobody looks: an agent that works moves its screen all the time', async () => {
  for (let piece = 0; piece < 5; piece += 1) { reader.moved(); await pass(1000); }
  reader.typed();
  await pass(500);
  for (let piece = 0; piece < 60; piece += 1) { reader.moved(); await pass(1000); }
  const before = looks;
  reader.moved();
  await pass(1000);
  expect([looks - before, looks < 15]).toStrictEqual([0, true]);
});

it('while the agent asks something nobody sees the line, and what was known stays so. After the end nothing is told', async () => {
  line = 'fix';
  reader.typed();
  await pass(500);
  line = null;
  reader.moved();
  await pass(500);
  expect([looks, told]).toStrictEqual([2, [true]]);
  reader.typed();
  reader.stop();
  await pass(60_000);
  expect(looks).toBe(2);
});
