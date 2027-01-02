import type { Spot } from '../board/board';
import { isSameName } from '../board/workflow';
import type { ThemeChoice } from '../look/own';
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

/** How the list of terminals stands in a window. */
export interface ListArrangement {
  /** In pixels. */
  readonly width: number;
  /** Only the terminals of one workflow stand in it: of that where the one in front is. Left out as long as the person has not chosen any. */
  readonly byWorkflow?: boolean | undefined;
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
  /** Left out until somebody has pulled at its edge, and by every program before 0.1.11. */
  readonly list?: ListArrangement | undefined;
  /** With whom the person works at which stage, the last one first. Left out until they have begun something there, and by every program before 0.1.11. */
  readonly begins?: readonly Begun[] | undefined;
  /** Left out until the person has chosen one, and by every program before 0.1.11. */
  readonly theme?: ThemeChoice | undefined;
  /** By its name. Left out as long as it is the usual one, and by every program before 0.1.11. */
  readonly font?: string | undefined;
  /** The terminal the person has had in front the last time. Left out while there was none, and by every program before 0.1.5. */
  readonly inFront?: Address | undefined;
}

/** With which agent the person has begun something new at a stage the last time; and the model and the effort by the words of that agent, when they have chosen them. */
export interface Begun extends Spot {
  readonly agent: string;
  readonly model?: string | undefined;
  readonly effort?: string | undefined;
}
/** More stages nobody has in use. */
const MOST_BEGINS = 200;

export type Way = 'down' | 'up';

export const DIALS: Readonly<Record<keyof Sizes, Dial>> = {
  terminalText: { least: 10, most: 32, step: 1, usual: 14 },
  rest: { least: 80, most: 200, step: 10, usual: 100 },
};

/** Narrower than that nobody can read a file, and no screen is wider. */
export const FILES_WIDTH = { least: 320, most: 4000, usual: 620 };
/** Narrower than that there is no name left in it, and the terminal needs its room. */
export const LIST_WIDTH = { least: 220, most: 640, usual: 312 };

export const USUAL_SETTINGS: Settings = { terminalText: DIALS.terminalText.usual, rest: DIALS.rest.usual, files: { open: false, width: FILES_WIDTH.usual }, markdown: 'text' };

/** The same settings with one of them a step up or down. At its end it stays. */
export function turned(settings: Settings, name: keyof Sizes, way: Way): Settings {
  const { least, most, step } = DIALS[name];
  const next = settings[name] + (way === 'up' ? step : -step);
  return { ...settings, [name]: Math.min(most, Math.max(least, next)) };
}

const isThere = ({ workflow, stage }: Spot, { workflow: other, stage: its }: Spot): boolean => isSameName(workflow, other) && isSameName(stage, its);
/** So the person has begun at this stage the last time; undefined when they never have. */
export const begunAt = ({ begins = [] }: Pick<Settings, 'begins'>, at: Spot): Begun | undefined => begins.find((one) => isThere(one, at));
/** And from now on so. */
export const withBegun = (settings: Settings, begun: Begun): Settings => ({ ...settings, begins: [begun, ...(settings.begins ?? []).filter((one) => !isThere(one, begun))].slice(0, MOST_BEGINS) });
