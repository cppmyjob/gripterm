import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Flow } from './flow';
import { StartQuestion } from './start-question';

let asked = 0;
let flow = new Flow();
let shows = true;
let question = new StartQuestion(flow, () => shows, () => undefined);
beforeEach(() => {
  vi.useFakeTimers();
  asked = 0;
  flow = new Flow();
  shows = true;
  question = new StartQuestion(flow, () => shows, () => { asked += 1; });
});
afterEach(() => { vi.useRealTimers(); });

it('a screen that has said something and stands still is asking', () => {
  flow.moved();
  vi.advanceTimersByTime(1500);
  expect(asked).toBe(0);
  vi.advanceTimersByTime(1000);
  expect(asked).toBe(1);
});

it('a program that has not said anything yet is only slow', () => {
  vi.advanceTimersByTime(9000);
  expect(asked).toBe(0);
});

it('a screen with nothing to read asks nothing: the console itself writes before the program does', () => {
  shows = false;
  flow.moved();
  vi.advanceTimersByTime(9000);
  expect(asked).toBe(0);
  shows = true;
  vi.advanceTimersByTime(250);
  expect(asked).toBe(1);
});

it('a picture that moves above the question does not hide it for ever', () => {
  for (let frame = 0; frame < 150; frame += 1) {
    flow.moved();
    vi.advanceTimersByTime(80);
  }
  expect(asked).toBe(1);
});

it('an agent that has said something about itself needs no guess', () => {
  flow.moved();
  question.answered();
  vi.advanceTimersByTime(60_000);
  expect(asked).toBe(0);
});

it('is asked once', () => {
  flow.moved();
  vi.advanceTimersByTime(60_000);
  expect(asked).toBe(1);
});
