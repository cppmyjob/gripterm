import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ALT, find, key, lay, openPage, page, press, program } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';
import { Sight } from './sight';

const LOOKED = { kind: 'look', terminal: { machine: 'home', number: 1 } };
let isHere = true;
let sight: Sight;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  isHere = true;
  vi.spyOn(document, 'hasFocus').mockImplementation(() => isHere);
  await openPage();
  sight = page.debugElement.injector.get(Sight);
  sight.isAtTheEnd = () => true;
});
afterEach(() => {
  page.destroy();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const seconds = async (count: number): Promise<void> => { vi.advanceTimersByTime(count * 1000); await page.whenStable(); };
const does = (what: string): void => { globalThis.dispatchEvent(new MouseEvent(what)); };
const comes = async (is: boolean): Promise<void> => { isHere = is; globalThis.dispatchEvent(new Event(is ? 'focus' : 'blur')); await page.whenStable(); };
/** Whether the program has been told that the person has looked, since it was asked the last time. */
const isTold = (): boolean => { const looks = program.deeds.filter((deed) => (deed as { readonly kind: string }).kind === 'look'); program.forget(); expect(looks.every((deed) => JSON.stringify(deed) === JSON.stringify(LOOKED))).toBe(true); return looks.length > 0; };

/** The turn of the one in front has ended a moment ago. Nobody has moved anything since. */
async function ends(): Promise<void> {
  does('pointermove');
  await seconds(1);
  await lay([marked(1, 'unseen'), terminal(2)]);
  program.forget();
}

it.each(['keydown', 'pointerdown', 'pointermove', 'wheel'])('whoever has the end of a turn in front of them has seen it when they have moved something since: %s', async (sign) => {
  await ends();
  await seconds(5);
  expect(isTold()).toBe(false);
  does(sign);
  await seconds(1);
  expect(isTold()).toBe(true);
});

it('not while the window is behind another one', async () => {
  await comes(false);
  await ends();
  does('pointermove');
  await seconds(1);
  expect(isTold()).toBe(false);
  await comes(true);
  expect(isTold()).toBe(true);
});

it('not while the settings lie over it, or while it is scrolled up', async () => {
  await ends();
  await key('Comma', { ctrlKey: true });
  await seconds(1);
  expect(isTold()).toBe(false);
  sight.isAtTheEnd = () => false;
  await press('Settings');
  await seconds(1);
  expect(isTold()).toBe(false);
  sight.isAtTheEnd = () => true;
  await seconds(1);
  expect(isTold()).toBe(true);
});

it('coming to it is enough, and nothing is told of one behind or of one that asks', async () => {
  await lay([marked(1, 'unseen'), terminal(2)]);
  await key('Digit2', ALT);
  program.forget();
  await seconds(1);
  expect(isTold()).toBe(false);
  await key('Digit1', ALT);
  expect(isTold()).toBe(true);
  await lay([marked(1, 'asks'), terminal(2)]);
  program.forget();
  await seconds(1);
  expect([isTold(), find('.waiting').textContent.trim()]).toStrictEqual([false, '1 waits for you Alt+J']);
});

it('not while Alt is held: the person is only on the way through the list', async () => {
  const alt = async (kind: 'keydown' | 'keyup'): Promise<void> => { document.dispatchEvent(new KeyboardEvent(kind, { key: 'Alt', altKey: kind === 'keydown', bubbles: true })); await page.whenStable(); };
  await ends();
  await alt('keydown');
  await seconds(2);
  expect(isTold()).toBe(false);
  await alt('keyup');
  expect(isTold()).toBe(true);
  await ends();
  await alt('keydown');
  await comes(false);
  await comes(true);
  await seconds(1);
  expect(isTold()).toBe(true);
});
