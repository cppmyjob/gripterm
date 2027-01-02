import { type Colour, contrast, isDark, mix, thin } from './colour';
import { type WindowColours, windowOf } from './derive';
import { TERMINAL_NAMES, type TerminalName } from './names';
import type { Theme } from './theme';
import { sixteenOf } from './themes';

/** What a terminal has beside the sixteen: its paper and its letters, where somebody writes, what is marked, and what one pulls to see what was before. */
export const AROUND_A_TERMINAL = ['background', 'foreground', 'cursor', 'selection', 'slider', 'slider-hot', 'slider-pressed'] as const;
type TerminalColours = Readonly<Record<TerminalName | (typeof AROUND_A_TERMINAL)[number], Colour>>;
/** A theme as the page needs it: every colour by its name, and none is left to guess. */
export interface Look {
  readonly isLight: boolean;
  readonly window: WindowColours;
  readonly terminal: TerminalColours;
}

const READ = 4.5;
const SLIDER = { rests: 0.17, hot: 0.33, pressed: 0.47 };
/** On light paper the bar would be far too dark below words that are marked. */
const MARKED_ON_LIGHT = 0.35;

/** What is marked in a terminal has the colour of the theme only when the words can be read on it. */
function selectionOf({ selection, foreground }: Theme, { base, bar }: WindowColours): Colour {
  if (selection !== undefined && contrast(foreground, selection) >= READ) return selection;
  return isDark(base) ? bar : mix(base, bar, MARKED_ON_LIGHT);
}

/** A theme never changes, so nobody has to work out its colours twice. */
const KNOWN = new WeakMap<Theme, Look>();
export function lookOf(theme: Theme): Look {
  const look = KNOWN.get(theme) ?? made(theme);
  KNOWN.set(theme, look);
  return look;
}

function made(theme: Theme): Look {
  const window = windowOf(theme);
  const { base, ink, dim } = window;
  const slider = (part: number): Colour => thin(dim, part);
  return {
    isLight: !isDark(base), window,
    terminal: {
      ...sixteenOf(theme), background: base, foreground: theme.foreground, cursor: theme.cursor ?? ink, selection: selectionOf(theme, window),
      slider: slider(SLIDER.rests), 'slider-hot': slider(SLIDER.hot), 'slider-pressed': slider(SLIDER.pressed),
    },
  };
}

/** The five colours from which somebody makes a theme of their own, and those of the terminal. Everything else follows from them. */
export function copyOf({ window: { base, ink, bar, calls, work }, terminal }: Look, name: string): Theme {
  const sixteen = Object.fromEntries(TERMINAL_NAMES.map((one) => [one, terminal[one]]));
  return { name, background: base, foreground: ink, terminal: sixteen, window: { bar, calls, work }, more: {}, moreOfWindow: {} };
}

/** What somebody has chosen and the window shows in another way, because nobody could have read it. */
export function movedIn(theme: Theme): readonly ('background' | 'bar' | 'calls' | 'foreground' | 'work')[] {
  const { base, ink, calls, work } = lookOf(theme).window;
  const wanted = { background: [theme.background, base], foreground: [theme.window.ink ?? theme.foreground, ink], calls: [theme.window.calls, calls], work: [theme.window.work, work] } as const;
  return (Object.entries(wanted) as [keyof typeof wanted, readonly [Colour | undefined, Colour]][]).filter(([, [one, now]]) => one !== undefined && one !== now).map(([name]) => name);
}
