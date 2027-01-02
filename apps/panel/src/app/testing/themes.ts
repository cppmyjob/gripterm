import { type ThemeChoice, ownThemeOf } from '@gripterm/core';
import { themesLetter } from '@gripterm/protocol';
import { find, page, press, program, root } from './open-page';

export const EVENING_TEXT = '{"name":"My evening","background":"#1c1724","foreground":"#ece6f2","window":{"bar":"#6a4a8c"}}';
export const EVENING = ownThemeOf('evening', EVENING_TEXT);
export const MINE: ThemeChoice = { kind: 'own', id: 'evening' };

/** The program says which themes there are, and which one the window has. */
export async function sayThemes(choice: ThemeChoice = MINE, own = [EVENING]): Promise<void> {
  program.say(themesLetter(choice, own));
  await settles();
}

/** What was asked has an answer a moment later. */
export async function settles(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve); });
  await page.whenStable();
}

/** With the settings open, and nothing said before counts. */
export async function openThemes(choice?: ThemeChoice, own = [EVENING]): Promise<void> {
  await sayThemes(choice, own);
  await press('Settings');
  program.forget();
}

/** The small windows, and a * behind the one that is chosen. */
export const tiles = (): readonly string[] => [...root().querySelectorAll('g-themes .tile')].map((tile) => `${tile.querySelector(':scope > span')?.textContent}${tile.ariaPressed === 'true' ? '*' : ''}`);
export async function pressThere(words: string): Promise<void> {
  find('g-settings button', words).click();
  await settles();
}
/** What the window has now, by the name of the colour. */
export const colour = (name: string): string => document.documentElement.style.getPropertyValue(`--${name}`);
