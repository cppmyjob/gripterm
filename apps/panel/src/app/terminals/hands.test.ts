import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { opened, withFiles } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const MAIN = terminal(1, { kind: 'idle' }, { group: 1 });
const TEST = terminal(7, { kind: 'idle' }, { name: 'test', group: 1, openedBy: 'task 1', opener: 1, closes: 'later' });
/** The terminals that are not to close by themselves now, by what the page has said the last. */
const held = (): readonly number[] | undefined => program.sent.flatMap((letter) => (letter.kind === 'hold' ? [letter.terminals.map(({ number }) => number)] : [])).at(-1);
const seconds = async (count: number): Promise<void> => { vi.advanceTimersByTime(count * 1000); await page.whenStable(); };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true });
  await openPage();
  await lay([MAIN, TEST]);
  await press('test');
  await seconds(6);
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

it('a terminal stays under the hands of the person: as long as they press, scroll or mark something there, and a little longer', async () => {
  expect(held()).toStrictEqual([]);
  for (const act of [new KeyboardEvent('keydown', { key: 'a', bubbles: true }), new WheelEvent('wheel', { bubbles: true }), new MouseEvent('pointerdown', { bubbles: true })]) {
    find('g-screen-view').dispatchEvent(act);
    await page.whenStable();
    const during = held();
    await seconds(6);
    expect([during, held()]).toStrictEqual([[7], []]);
  }
});

it('so it does while they write a name or a note for it, or are asked whether to close it', async () => {
  for (const [begin, end] of [['KeyE', 'Escape'], ['KeyX', 'Escape']] as const) {
    await lay([MAIN, { ...TEST, state: { kind: 'waiting', about: null } }]);
    await key(begin, ALT);
    await seconds(20);
    const during = held();
    await key(end);
    await seconds(6);
    expect([during, held()]).toStrictEqual([[7], []]);
  }
});

it('and as long as words for it stand below a file that nobody has sent, also when another one is in front by then', async () => {
  await withFiles(recent('a.ts'));
  await opened('a.ts', textFile(at('a.ts'), 'one'));
  await key('KeyK', ALT);
  const field = find('g-reply input') as HTMLInputElement;
  field.value = 'half a sentence';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await press('task 1');
  await seconds(60);
  expect(held()).toStrictEqual([7]);
});

it('nothing is said about terminals that only the person closes', async () => {
  await press('task 1');
  await seconds(6);
  find('g-screen-view').dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  await page.whenStable();
  expect(held()).toStrictEqual([]);
});
