import type { Look } from '@gripterm/core';
import type { ITheme } from '@xterm/xterm';

/** The colours of a terminal, by the names the library has for them. */
export function inATerminal({ terminal }: Look): ITheme {
  const { background, foreground, cursor, selection, slider, 'slider-hot': hot, 'slider-pressed': pressed, purple, brightPurple, ...others } = terminal;
  return {
    ...others, background, foreground, cursor, cursorAccent: background, selectionBackground: selection, magenta: purple, brightMagenta: brightPurple,
    scrollbarSliderBackground: slider, scrollbarSliderHoverBackground: hot, scrollbarSliderActiveBackground: pressed,
  };
}
