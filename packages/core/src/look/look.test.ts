import { expect, it } from 'vitest';
import { contrast } from './colour';
import { copyOf, lookOf, movedIn } from './look';
import type { Theme } from './theme';
import { GRIPTERM, READY, isReady } from './themes';

const themeOf = (over: Partial<Theme>): Theme => ({ name: 'x', background: '#1c1724', foreground: '#ece6f2', terminal: {}, window: {}, more: {}, moreOfWindow: {}, ...over });

it('a terminal has the paper of the window, and the usual colours where the theme says none: those for light paper on light paper', () => {
  const [dark, light] = [lookOf(themeOf({ terminal: { red: '#e0787a' } })), lookOf(themeOf({ background: '#ffffff', foreground: '#202020' }))];
  expect([dark.isLight, dark.terminal.background, dark.terminal.red, dark.terminal.green]).toStrictEqual([false, '#1c1724', '#e0787a', GRIPTERM.terminal.green]);
  expect([light.isLight, light.terminal.green]).toStrictEqual([true, READY.day.terminal.green]);
});

it('what is marked in a terminal has the colour of the theme only when the words can be read on it', () => {
  const marked = (over: Partial<Theme>): string => lookOf(themeOf(over)).terminal.selection;
  expect([marked({ selection: '#3e3451' }), marked({ selection: '#ffffff' }), marked({ selection: '#ffffff', window: { bar: '#6a4a8c' } })]).toStrictEqual(['#3e3451', '#2e6f8e', '#6a4a8c']);
  expect(contrast('#202020', marked({ background: '#ffffff', foreground: '#202020' })) >= 4.5).toBe(true);
});

it('whoever makes their own begins with five colours of the one that is there, and hears which of them nobody could read', () => {
  const mine = copyOf(lookOf(READY.graphite), 'Mine');
  expect(mine).toStrictEqual({ name: 'Mine', background: '#1b1b1c', foreground: '#e4e4e4', terminal: READY.graphite.terminal, window: { bar: '#4d5a66', calls: expect.any(String) as string, work: expect.any(String) as string }, more: {}, moreOfWindow: {} });
  expect([movedIn(mine), movedIn({ ...mine, foreground: '#303030', window: { ...mine.window, calls: '#402020' } }), movedIn(themeOf({ background: '#a84b31', foreground: '#ffffff' }))]).toStrictEqual([[], ['foreground', 'calls'], ['background']]);
});

it('the ready ones are known by their names, and nothing else is', () => {
  expect(['day', 'contrast', 'toString', 'Day'].map(isReady)).toStrictEqual([true, true, false, false]);
});
