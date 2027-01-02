import { describe, expect, it } from 'vitest';
import { apart, contrast, over } from './colour';
import { type WindowColours, weakIn, windowOf } from './derive';
import { TERMINAL_NAMES, WINDOW_NAMES } from './names';
import type { Theme } from './theme';
import { GRIPTERM, READY } from './themes';

const themeOf = (background: string, foreground: string, besides: Partial<Theme> = {}): Theme => ({ name: 'x', background, foreground, terminal: {}, window: {}, more: {}, moreOfWindow: {}, ...besides });

/** Numbers that look as if nobody had chosen them, and are the same every time. */
function numbers(): () => number {
  let now = 7;
  return () => { now = (now * 1_103_515_245 + 12_345) % 2_147_483_648; return now / 2_147_483_648; };
}

describe('all colours of a window', () => {
  it('follow from two, and every one has its name', () => {
    const colours = windowOf(themeOf('#1c1724', '#ece6f2'));
    expect([Object.keys(colours).toSorted(), weakIn(colours)]).toStrictEqual([['base', ...WINDOW_NAMES].toSorted(), []]);
    expect(Object.values(colours).every((colour) => /^#[\da-f]{6}(?:[\da-f]{2})?$/u.test(colour))).toBe(true);
  });

  it('are those somebody has named, when they can be read. Our own are, all of them', () => {
    const { background: base, window } = GRIPTERM;
    expect(windowOf(GRIPTERM)).toStrictEqual({ base, ...window });
    for (const theme of Object.values(READY)) expect([theme.name, weakIn(windowOf(theme))]).toStrictEqual([theme.name, []]);
  });

  it('can be read whatever somebody has named, also on paper between light and dark, and the one that calls is like no other', () => {
    const random = numbers();
    const colour = (): string => `#${Array.from({ length: 3 }, () => Math.floor(random() * 256).toString(16).padStart(2, '0')).join('')}`;
    const some = <Name extends string>(names: readonly Name[], part: number): Partial<Record<Name, string>> => Object.fromEntries(names.filter(() => random() < part).map((name) => [name, colour()])) as Partial<Record<Name, string>>;
    const themes = Array.from({ length: 40 }, () => themeOf(colour(), colour(), { terminal: some(TERMINAL_NAMES, 0.6), window: some(WINDOW_NAMES, 0.2) }));
    expect(themes.filter((theme) => weakIn(windowOf(theme)).length > 0)).toStrictEqual([]);
  });

  it.each<[string, Theme, (colours: WindowColours) => unknown, unknown]>([
    ['letters as warm as the colour that calls become grey, and not that colour', themeOf('#101010', '#ff8877'), ({ ink, calls }) => [apart(ink, calls) >= 0.1, calls], [true, '#ff7a6a']],
    ['letters nobody sees on the paper become lighter', themeOf('#101010', '#1a1a1a'), ({ ink, base }) => [contrast(ink, base) >= 7, base], [true, '#101010']],
    ['a grey that is to call does not: the usual colour does', themeOf('#101010', '#eeeeee', { window: { calls: '#bbbbbb' } }), ({ calls }) => calls, '#ff7a6a'],
    ['another colour may call, and then nobody works in that one', themeOf('#101010', '#eeeeee', { window: { calls: '#3a9ce7' } }), ({ calls, work }) => [apart(calls, '#3a9ce7') < 0.05, apart(calls, work) >= 0.1], [true, true]],
    ['and when no blue can be told from it, in the colour of the other words', themeOf('#46b4ee', '#0e480f', { window: { calls: '#181f7b', side: '#ff4977' } }), ({ calls, work, ink }) => [work === ink, apart(calls, work) >= 0.1], [true, true]],
    ['words on a light bar are dark', themeOf('#101010', '#eeeeee', { window: { bar: '#e0e0c0' } }), (colours) => colours['on-bar'], '#000000'],
    ['a comment on a word that has changed is read too, and that it has changed is still seen', themeOf('#fcfdfd', '#1d2a31'), (colours) => [contrast(colours['c-note'], over(colours.come, over(colours['come-line'], colours.base))) >= 4.5, colours.come.slice(7)], [true, '4d']],
    ['and paper on which no colour can be read becomes darker or lighter', themeOf('#a84b31', '#101010'), ({ base }) => [base === '#a84b31', apart(base, '#a84b31') < 0.2], [false, true]],
  ])('%s', (_what, theme, what, is) => {
    expect(what(windowOf(theme))).toStrictEqual(is);
  });
});

it('tells which word is too weak on what, and which colour nobody can tell from the one that calls', () => {
  const colours = { ...windowOf(GRIPTERM), dim: '#50606a', work: '#ff8070', veil: '#ffffffee' };
  expect(weakIn(colours)).toStrictEqual(expect.arrayContaining(['dim on base', 'ink on veil on base', 'work like calls']));
});
