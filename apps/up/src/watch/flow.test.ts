import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Flow } from './flow';

let told: string[] = [];
let flow = new Flow();
beforeEach(() => {
  vi.useFakeTimers();
  told = [];
  flow = new Flow();
  flow.onChange((change) => { told.push(change); });
});
afterEach(() => { vi.useRealTimers(); });

it('tells when the screen begins to move and when it falls silent, once each', () => {
  for (let piece = 0; piece < 10; piece += 1) {
    flow.moved();
    vi.advanceTimersByTime(200);
  }
  expect(told).toStrictEqual(['moves']);
  vi.advanceTimersByTime(600);
  expect(told).toStrictEqual(['moves', 'quiet']);
  flow.moved();
  expect(told).toStrictEqual(['moves', 'quiet', 'moves']);
});

it('knows for how long it has been silent, and that nothing has moved yet', () => {
  expect(flow.silentMs).toBeNull();
  flow.moved();
  vi.advanceTimersByTime(5000);
  expect(flow.silentMs).toBe(5000);
});

it('says nothing after it was stopped', () => {
  flow.moved();
  flow.stop();
  vi.advanceTimersByTime(5000);
  expect(told).toStrictEqual(['moves']);
});
