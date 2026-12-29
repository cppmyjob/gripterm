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
