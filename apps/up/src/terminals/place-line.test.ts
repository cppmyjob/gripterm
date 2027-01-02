import type { AgentNews, News } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SILENT } from '../testing/silent';
import type { Hears } from './kept-program';
import { Place } from './place';

const ESC = '\u001B';
const ASKS = { kind: 'state', state: { kind: 'waiting', about: 'asks something before it starts' } };

let news: News[] = [];
let program: Hears | null = null;
let tell: (one: AgentNews) => void = () => undefined;
let place: Place;
beforeEach(() => {
  vi.useFakeTimers();
  news = [];
  place = new Place({
    size: { cols: 40, rows: 6 }, windowsBuild: null, learn: (one) => { news.push(one); }, asks: () => undefined, gave: () => undefined, named: () => undefined,
    start: (_program, _size, hears) => { program = hears; return { write: () => undefined, resize: () => undefined, hold: () => undefined, stop: () => undefined }; },
  });
  // Where one writes to this agent a sign stands before the line.
  const reads = { ...SILENT, line: ({ rows: [first = ''] }: { readonly rows: readonly string[] }): string | null => (first.startsWith('> ') ? first.slice('> '.length) : null) };
  place.run({ file: 'agent', args: [], folder: '/work', env: {} }, { follow: (_running, says) => { tell = says; return () => undefined; }, ask: async () => await Promise.resolve(null), reads });
  program?.started(77);
});
afterEach(() => { vi.useRealTimers(); place.close(); });

it('an agent that shows its line and says nothing yet only takes its time. When the line is gone and the screen stands still it asks something', async () => {
  program?.text('> Ask me to do anything');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(news).toStrictEqual([]);
  program?.text(`${ESC}[2J${ESC}[HDo you trust this folder?`);
  await vi.advanceTimersByTimeAsync(2600);
  expect(news).toStrictEqual([ASKS]);
});

it('what it says while somebody looks for its line counts, and no guess', async () => {
  program?.text('Do you trust this folder?');
  await vi.advanceTimersByTimeAsync(2000);
  vi.advanceTimersByTime(300);
  tell({ kind: 'state', state: { kind: 'idle' } });
  await vi.advanceTimersByTimeAsync(3000);
  expect(news).toStrictEqual([{ kind: 'state', state: { kind: 'idle' } }]);
});
