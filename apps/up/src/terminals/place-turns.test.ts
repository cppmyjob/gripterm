import type { AgentNews, News, Said } from '@gripterm/core';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { SILENT } from '../testing/silent';
import type { Hears } from './kept-program';
import { Place } from './place';

const nothing = (): void => undefined;
let news: News[] = [];
/** The words of the agent that went with them. */
let words: string[] = [];
/** The commands that the agent was given. */
let given: string[] = [];
let hears: Hears;
let tell: (one: AgentNews) => void = nothing;
let isAsking = false;
let place: Place;

/** Whatever stands on its screen, this agent asks it. */
const said = (text: string): Said => (isAsking ? { kind: 'choice', words: text } : { kind: 'answer', paragraphs: [text], isWhole: true });
function run(begins?: string): void {
  place.run({ file: 'agent', args: [], folder: '/work', env: {} }, {
    follow: (_running, listener) => { tell = listener; return nothing; }, ask: async () => await Promise.resolve(null), ...(begins === undefined ? {} : { words: begins }),
    reads: { ...SILENT, said: ({ rows }) => said(rows.join(' ').trim()), refuses: ({ rows }) => rows.flatMap((row) => /^Unknown: (\S+)/u.exec(row)?.[1] ?? []), line: ({ rows: [first = ''] }) => first.trim() },
  });
  hears.started(77);
}
const becomes = (kind: 'idle' | 'waiting' | 'working'): void => { isAsking = kind === 'waiting'; tell({ kind: 'state', state: kind === 'waiting' ? { kind, about: null } : { kind } }); };

beforeEach(() => {
  [news, words, given] = [[], [], []];
  place = new Place({
    size: { cols: 40, rows: 6 }, windowsBuild: null, named: nothing,
    learn: (one, its = null) => { news.push(one); if (its !== null) words.push(its); },
    asks: (its) => { words.push(`asks ${its}`); },
    gave: (command, isFirst) => { given.push(`${command}${isFirst ? ', first' : ''}`); },
    start: (_program, _size, listens) => { hears = listens; return { write: nothing, resize: nothing, hold: nothing, stop: nothing }; },
  });
  run();
});
afterEach(() => { place.close(); });

it('a turn begins with what the person has sent and ends with the last words on the screen, and while the agent waits its question is told', async () => {
  becomes('idle');
  place.type('\r');
  becomes('working');
  hears.text('Shall I move it?');
  becomes('idle');
  await expect.poll(() => words, { timeout: 40_000 }).toStrictEqual(['Shall I move it?']);
  becomes('waiting');
  await expect.poll(() => words.at(-1), { timeout: 40_000 }).toBe('asks Shall I move it?');
  expect(news.map((one) => (one.kind === 'turn-over' ? one.how : one.kind)).filter((kind) => kind !== 'line')).toStrictEqual(['state', 'answered', 'state', 'question', 'state', 'state']);
});

it('what Gripterm writes there itself begins no turn of the person and is no message of theirs. It knows when they are writing', async () => {
  becomes('idle');
  place.paste('Gripterm, not the person: go on', 'gripterm');
  place.type('\r', 'gripterm');
  becomes('working');
  hears.text('Done.');
  becomes('idle');
  await expect.poll(() => words, { timeout: 40_000 }).toStrictEqual(['Done.']);
  expect([news.map(({ kind }) => kind), place.isInUse]).toStrictEqual([['state', 'state', 'turn-over', 'state'], false]);
  // The window comes to the front, and that is no key.
  place.type('\u001B[I');
  expect(place.isInUse).toBe(false);
  place.type('x');
  expect(place.isInUse).toBe(true);
});

it('a command that the agent does not know begins no turn. What was sent with it is told as soon as the screen says so, also when that was there from its start', async () => {
  const thrown = (): readonly string[] => news.flatMap((one) => (one.kind === 'unknown-command' ? [one.words] : []));
  becomes('idle');
  place.paste('/review SHOP-1');
  place.type('\r');
  hears.text('Unknown: /review\r\n');
  await expect.poll(thrown, { timeout: 40_000 }).toStrictEqual(['/review SHOP-1']);
  // The same once more is another one.
  place.paste('/review SHOP-2');
  place.type('\r');
  hears.text('Unknown: /review\r\n');
  await expect.poll(thrown, { timeout: 40_000 }).toStrictEqual(['/review SHOP-1', '/review SHOP-2']);
  // What the person goes on writing there is no word from a card any more.
  place.paste('/review SHOP-3');
  place.type(' ');
  place.type('\r');
  hears.text('Unknown: /review\r\n');
  run('/start here');
  hears.text('Unknown: /start\r\n');
  await expect.poll(thrown, { timeout: 40_000 }).toStrictEqual(['/review SHOP-1', '/review SHOP-2', '/start here']);
});

it('a command is given when the agent begins to work on it: one the person has written, one from elsewhere and one it was started with. Its first words on that turn come after that', async () => {
  becomes('idle');
  for (const sign of '/plan it') place.type(sign);
  hears.text('/plan it');
  place.type('\r');
  hears.text('\u001B[2J\u001B[H');
  await new Promise((resolve) => { setTimeout(resolve, 500); });
  expect(given).toStrictEqual([]);
  becomes('working');
  expect(given).toStrictEqual(['/plan']);
  becomes('idle');
  place.paste('/code');
  place.type('\r');
  await new Promise((resolve) => { setTimeout(resolve, 500); });
  becomes('working');
  run('/start here');
  becomes('idle');
  becomes('working');
  expect(given).toStrictEqual(['/plan', '/code', '/start, first']);
});

it('nothing is told of a turn when another program has come, or the place is closed', async () => {
  becomes('working');
  becomes('idle');
  run();
  becomes('working');
  becomes('idle');
  place.close();
  await new Promise((resolve) => { setTimeout(resolve, 1000); });
  expect(news.filter(({ kind }) => kind === 'turn-over')).toStrictEqual([]);
});

it('a conversation the person has gone to with a key is told as one', () => {
  tell({ kind: 'conversation', id: 'first' });
  place.type('\r');
  tell({ kind: 'conversation', id: 'other' });
  expect(news.filter(({ kind }) => kind === 'conversation')).toStrictEqual([{ kind: 'conversation', id: 'first' }, { kind: 'conversation', id: 'other', byThePerson: true }]);
});
