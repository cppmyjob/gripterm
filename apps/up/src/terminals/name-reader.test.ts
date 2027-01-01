import type { TerminalState } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NameReader } from './name-reader';

let screen: readonly string[] = [];
let told: (readonly string[])[] = [];
let reader = new NameReader(() => screen, () => undefined);
beforeEach(() => {
  vi.useFakeTimers();
  screen = [];
  told = [];
  reader = new NameReader((most) => screen.slice(-most), (words) => { told.push(words); });
});
afterEach(() => { vi.useRealTimers(); });
const becomes = (kind: Exclude<TerminalState['kind'], 'stopped' | 'waiting'>): void => { reader.hear({ kind: 'state', state: { kind } }); };

describe('names on the screen of a terminal', () => {
  it('are read a moment after it has changed, and once for everything that comes in that moment. A new one is read sooner: when the next words of the person have waited already, the answer before them goes by in less than a second', () => {
    becomes('working');
    vi.advanceTimersByTime(1000);
    screen = ['Wrote a file'];
    for (let piece = 0; piece < 5; piece += 1) reader.moved();
    vi.advanceTimersByTime(999);
    expect(told).toStrictEqual([[]]);
    vi.advanceTimersByTime(1);
    expect(told).toStrictEqual([[], []]);
    vi.advanceTimersByTime(60_000);
    expect(told).toHaveLength(2);
    screen = ['Look at src/a.ts, please', 'It works'];
    reader.moved();
    vi.advanceTimersByTime(300);
    screen = ['A long answer that names nothing'];
    reader.moved();
    vi.advanceTimersByTime(999);
    expect(told.slice(2)).toStrictEqual([['src/a.ts']]);
    vi.advanceTimersByTime(1);
    expect(told.slice(2)).toStrictEqual([['src/a.ts'], []]);
    // One that was there the last time is no reason to hurry.
    screen = ['Look at src/a.ts, please'];
    reader.moved();
    vi.advanceTimersByTime(300);
    screen = ['Look at src/a.ts, please', 'It works, 2 s'];
    reader.moved();
    vi.advanceTimersByTime(999);
    expect(told.slice(4)).toStrictEqual([['src/a.ts']]);
  });

  it('are not read while it rests: then a person writes there', () => {
    screen = ['src/a.ts'];
    for (const kind of ['starting', 'idle', 'background'] as const) { becomes(kind); reader.moved(); }
    reader.link('file:///work/b.ts');
    vi.advanceTimersByTime(60_000);
    expect(told).toStrictEqual([]);
  });

  it('are read when it asks, when nobody knows what it does, and once more when its turn is over', () => {
    screen = ['May I write src/a.ts?'];
    reader.hear({ kind: 'state', state: { kind: 'waiting', about: null } });
    vi.advanceTimersByTime(1000);
    becomes('unclear');
    becomes('idle');
    screen = ['Wrote src/b.ts'];
    vi.advanceTimersByTime(1000);
    reader.moved();
    vi.advanceTimersByTime(60_000);
    expect(told).toStrictEqual([['src/a.ts'], ['src/b.ts']]);
  });

  it('those in the last words are read, also when a look was due just before these come', () => {
    becomes('working');
    vi.advanceTimersByTime(990);
    becomes('idle');
    vi.advanceTimersByTime(20);
    screen = ['Look at src/last.ts'];
    vi.advanceTimersByTime(60_000);
    expect(told).toStrictEqual([['src/last.ts']]);
  });

  it('those in the last words are read before the next turn can push them off the screen, and what is drawn late is read too', () => {
    becomes('working');
    becomes('idle');
    screen = ['Look at src/last.ts'];
    reader.moved();
    vi.advanceTimersByTime(400);
    becomes('working');
    screen = ['A long answer that names nothing.'];
    reader.moved();
    vi.advanceTimersByTime(60_000);
    becomes('idle');
    vi.advanceTimersByTime(400);
    screen = ['Look at src/late.ts'];
    reader.moved();
    vi.advanceTimersByTime(60_000);
    expect(told).toStrictEqual([['src/last.ts'], [], [], ['src/late.ts']]);
  });

  it('the last ones are read when the program ends, and none when the terminal is closed', () => {
    becomes('working');
    screen = ['src/a.ts'];
    reader.hear({ kind: 'ended', code: 0, why: null });
    expect(told).toStrictEqual([['src/a.ts']]);
    reader.moved();
    reader.stop();
    vi.advanceTimersByTime(60_000);
    expect(told).toHaveLength(1);
  });

  it('a link leads to its file, and one to the web to none', () => {
    becomes('working');
    for (const address of ['file:///work/my%20shop/a.ts#L3', 'docs/b.md', 'https://example.com/c.ts', 'docs/b.md']) reader.link(address);
    vi.advanceTimersByTime(1000);
    expect(told).toStrictEqual([['/work/my shop/a.ts', 'docs/b.md']]);
  });
});
