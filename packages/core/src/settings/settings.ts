/** How far a setting can be turned, in what steps, and where it stands until somebody touches it. */
interface Dial {
  readonly least: number;
  readonly most: number;
  readonly step: number;
  readonly usual: number;
}

/**
 * How big things are in a window. That belongs to whoever looks into it, not to the
 * machine the agents work on.
 */
export interface Settings {
  /** The text of a terminal, in pixels. */
  readonly terminalText: number;
  /** The list, the buttons and all the rest, in percent. */
  readonly rest: number;
}

export type Way = 'down' | 'up';

export const DIALS: Readonly<Record<keyof Settings, Dial>> = {
  terminalText: { least: 10, most: 32, step: 1, usual: 14 },
  rest: { least: 80, most: 200, step: 10, usual: 100 },
};

export const USUAL_SETTINGS: Settings = { terminalText: DIALS.terminalText.usual, rest: DIALS.rest.usual };

/** The same settings with one of them a step up or down. At its end it stays. */
export function turned(settings: Settings, name: keyof Settings, way: Way): Settings {
  const { least, most, step } = DIALS[name];
  const next = settings[name] + (way === 'up' ? step : -step);
  return { ...settings, [name]: Math.min(most, Math.max(least, next)) };
}
