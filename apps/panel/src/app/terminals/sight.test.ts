import type { PageLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { opened, withFiles } from '../testing/files-page';
import { ALT, key, lay, openPage, page, press, program } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';

let isHere = true;
beforeEach(async () => {
  isHere = true;
  vi.spyOn(document, 'hasFocus').mockImplementation(() => isHere);
  await openPage();
  await lay([marked(1, 'unseen'), terminal(2)]);
});
afterEach(() => {
  page.destroy();
  vi.restoreAllMocks();
});

const comes = async (is: boolean): Promise<void> => { isHere = is; globalThis.dispatchEvent(new Event(is ? 'focus' : 'blur')); await page.whenStable(); };
/** What the program was told since it was asked the last time: which terminal the person has before them, one after the other. */
const told = (): readonly (number | null)[] => { const views = program.sent.filter((letter): letter is Extract<PageLetter, { kind: 'view' }> => letter.kind === 'view'); program.forget(); return views.map(({ terminal: one }) => one?.number ?? null); };

it('the program hears which terminal the person has before them: the one they choose, in whichever way, and at once', async () => {
  expect(told().at(-1)).toBe(1);
  await key('Digit2', ALT);
  await press('task 1');
  expect(told()).toStrictEqual([2, 1]);
  // Everything else that becomes known of it changes nothing.
  await lay([marked(1, 'unseen', { forMs: 9 }), terminal(2)]);
  expect(told()).toStrictEqual([]);
});

it('none while the window is behind another one, or while a form, the settings or a file in the whole width lies over the terminal', async () => {
  told();
  await comes(false);
  await comes(true);
  await key('KeyN', ALT);
  await press('Cancel');
  await key('Comma', { ctrlKey: true });
  await press('Settings');
  expect(told()).toStrictEqual([null, 1, null, 1, null, 1]);
  await withFiles(recent('a.ts'));
  await opened('a.ts', textFile(at('a.ts'), 'one'));
  expect(told()).toStrictEqual([]);
  await key('KeyK', ALT);
  expect(told()).toStrictEqual([null]);
  await key('KeyK', ALT);
  expect(told()).toStrictEqual([1]);
});

it('none of those that are passed by while Alt is held: the person is only on the way through the list. The one they were at stays in view, and Alt may be let go in another window', async () => {
  const alt = async (kind: 'keydown' | 'keyup'): Promise<void> => { document.dispatchEvent(new KeyboardEvent(kind, { key: 'Alt', altKey: kind === 'keydown', bubbles: true })); await page.whenStable(); };
  told();
  await alt('keydown');
  await alt('keydown');
  expect(told()).toStrictEqual([]);
  await key('Digit2', ALT);
  expect(told()).toStrictEqual([null]);
  await alt('keyup');
  expect(told()).toStrictEqual([2]);
  await alt('keydown');
  await comes(false);
  await comes(true);
  expect(told()).toStrictEqual([null, 2]);
});
