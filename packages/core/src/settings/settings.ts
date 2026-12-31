import type { Address } from '../terminal/address';

/** How far a setting can be turned, in what steps, and where it stands until somebody touches it. */
interface Dial {
  readonly least: number;
  readonly most: number;
  readonly step: number;
  readonly usual: number;
}

/** Where the files are in a window. */
export interface Arrangement {
  readonly open: boolean;
  /** Beside a terminal, in pixels. */
  readonly width: number;
}

/** What of the board belongs to a window: whether it is open there, which of its lanes are folded, and in which order they stand. */
export interface BoardArrangement {
  readonly open: boolean;
  /** By the names of their files. */
  readonly folded: readonly string[];
  /** Those that are not in it come after those that are. */
  readonly order: readonly string[];
}

/** What can be turned step by step. */
interface Sizes {
  /** The text of a terminal, in pixels. */
  readonly terminalText: number;
  /** The list, the buttons and all the rest, in percent. */
  readonly rest: number;
}

/**
 * How big things are in a window, where they are and how they open. That belongs to
 * whoever looks into it, not to the machine the agents work on.
 */
export interface Settings extends Sizes {
  readonly files: Arrangement;
  /** Markdown opens as it is meant to be read, or as its text like any other file: the way the person has wanted it the last time. */
  readonly markdown: 'read' | 'text';
  /** Left out until somebody has opened the board, and by every program before 0.1.10. */
  readonly board?: BoardArrangement | undefined;
  /** The terminal the person has had in front the last time. Left out while there was none, and by every program before 0.1.5. */
  readonly inFront?: Address | undefined;
}

export type Way = 'down' | 'up';

export const DIALS: Readonly<Record<keyof Sizes, Dial>> = {
  terminalText: { least: 10, most: 32, step: 1, usual: 14 },
  rest: { least: 80, most: 200, step: 10, usual: 100 },
};

/** Narrower than that nobody can read a file, and no screen is wider. */
export const FILES_WIDTH = { least: 320, most: 4000, usual: 620 };

export const USUAL_SETTINGS: Settings = { terminalText: DIALS.terminalText.usual, rest: DIALS.rest.usual, files: { open: false, width: FILES_WIDTH.usual }, markdown: 'text' };

/** The same settings with one of them a step up or down. At its end it stays. */
export function turned(settings: Settings, name: keyof Sizes, way: Way): Settings {
  const { least, most, step } = DIALS[name];
  const next = settings[name] + (way === 'up' ? step : -step);
  return { ...settings, [name]: Math.min(most, Math.max(least, next)) };
}
