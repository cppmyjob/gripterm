import { GRIPTERM, READY, type ThemeChoice, USUAL_THEME, lookOf, ownThemeOf } from '@gripterm/core';
import { expect, it } from 'vitest';
import { readProgramLetter, writeLetter } from './letters';
import { type ThemesLetter, themesLetter } from './themes';

const EVENING = ownThemeOf('evening', '{"name":"My evening","background":"#1c1724","foreground":"#ece6f2"}');
const BROKEN = ownThemeOf('broken', '{');
const CHOICE: ThemeChoice = { kind: 'own', id: 'evening' };

it('says which themes there are, with the few colours of a small picture, and all the colours of the one the window has', () => {
  const { all, choice, look, says } = themesLetter(CHOICE, [EVENING, BROKEN]);
  expect(all.map(({ choice: { kind, id }, name, small, wrong }) => [kind, id, name, small?.base ?? null, wrong?.line ?? null])).toStrictEqual([
    ...Object.entries(READY).map(([id, { name, background }]) => ['ready', id, name, background, null]),
    ['own', 'evening', 'My evening', '#1c1724', null], ['own', 'broken', 'broken', null, 1],
  ]);
  expect([choice, look.window.base, says]).toStrictEqual([CHOICE, '#1c1724', null]);
});

it('and why it looks as usual when that one is not there', () => {
  const { choice, look, says } = themesLetter(CHOICE, []);
  expect([choice, look, says]).toStrictEqual([USUAL_THEME, lookOf(GRIPTERM), 'The theme \u201Cevening\u201D is not here, so the window looks as usual.']);
});

it('arrives as it was written, and a word where a colour belongs is no colour: nobody writes into the style of the page with that', () => {
  const letter = themesLetter(CHOICE, [EVENING, BROKEN]);
  expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  const wrong = (bar: string): ThemesLetter => ({ ...letter, look: { ...letter.look, window: { ...letter.look.window, bar } } });
  expect(['red', 'url(//x)', '#12345', '#123456'].map((bar) => readProgramLetter(writeLetter(wrong(bar))).ok)).toStrictEqual([false, false, false, true]);
});
