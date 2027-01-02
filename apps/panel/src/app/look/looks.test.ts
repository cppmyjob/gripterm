import { GRIPTERM, READY, USUAL_SETTINGS, contrast, lookOf } from '@gripterm/core';
import { type ThemesLetter, themesLetter } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { lay, openPage, page, program } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';
import { Looks } from './looks';

beforeEach(openPage);
afterEach(() => { page.destroy(); });

const { style } = document.documentElement;
const colour = (name: string): string => style.getPropertyValue(`--${name}`);
const looks = (): Looks => page.debugElement.injector.get(Looks);
async function say(letter: ThemesLetter): Promise<void> {
  program.say(letter);
  await page.whenStable();
}

it('the window keeps the colours it has come with until the program says which those are, and then they change at once', async () => {
  style.setProperty('--base', '#123456');
  await lay([terminal(1)]);
  expect(colour('base')).toBe('#123456');
  await say(themesLetter({ kind: 'ready', id: 'day' }, []));
  const { window } = lookOf(READY.day);
  expect([colour('base'), colour('c-word'), colour('shade'), style.getPropertyValue('color-scheme')]).toStrictEqual([window.base, window['c-word'], window.shade, 'light']);
  expect(looks().themes()?.choice).toStrictEqual({ kind: 'ready', id: 'day' });
  await say(themesLetter({ kind: 'ready', id: 'gripterm' }, []));
  expect([colour('base'), style.getPropertyValue('color-scheme')]).toStrictEqual([GRIPTERM.background, 'dark']);
});

it('while the person makes a theme the window has that one, whatever the program says meanwhile', async () => {
  await say(themesLetter({ kind: 'ready', id: 'gripterm' }, []));
  looks().try(READY.contrast);
  await page.whenStable();
  expect(colour('base')).toBe('#000000');
  await say(themesLetter({ kind: 'ready', id: 'day' }, []));
  expect(colour('base')).toBe('#000000');
  looks().try(null);
  await page.whenStable();
  expect(colour('base')).toBe(READY.day.background);
});

it('an icon that somebody has drawn for a dark editor can be seen on light paper too, and is as it was where it can be seen already', async () => {
  await say(themesLetter({ kind: 'ready', id: 'gripterm' }, []));
  expect([looks().onPaper('#cbcb41'), looks().onPaper(null)]).toStrictEqual(['#cbcb41', lookOf(GRIPTERM).window.file]);
  await say(themesLetter({ kind: 'ready', id: 'day' }, []));
  const { base, pick } = lookOf(READY.day).window;
  const now = looks().onPaper('#cbcb41');
  expect([now === looks().onPaper('#cbcb41'), contrast(now, base) >= 3, contrast(now, pick) >= 3, contrast('#cbcb41', base) >= 3]).toStrictEqual([true, true, true, false]);
});

it('the files are written in the font the person has chosen for the terminals', async () => {
  expect(colour('mono')).toBe('"Signs", "Cascadia Mono", Consolas, Menlo, monospace');
  program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, font: 'Hack' } });
  await page.whenStable();
  expect(colour('mono')).toContain('"Hack", ');
});
