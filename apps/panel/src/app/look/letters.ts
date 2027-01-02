/** "Signs" has one sign only, see styles.css. Behind it stands the font the person has chosen, and then those that every Windows or Mac has. */
const USUAL = ['Cascadia Mono', 'Consolas', 'Menlo'] as const;

/** The font of the terminals and the files, and what stands behind it for a sign that it does not have. */
export function lettersWith(font?: string): string {
  const chosen = font === undefined ? [] : [JSON.stringify(font)];
  return ['"Signs"', ...chosen, '"Cascadia Mono"', 'Consolas', 'Menlo', 'monospace'].join(', ');
}

/** What many people have for a terminal. Those that are on this computer can be chosen from a list, and any other one by its name. */
const KNOWN = [
  ...USUAL, 'Cascadia Code', 'Cascadia Next SC', 'Courier New', 'Lucida Console', 'Lucida Sans Typewriter', 'Monaco', 'SF Mono', 'Andale Mono', 'PT Mono',
  '0xProto', 'Agave', 'Anonymous Pro', 'CaskaydiaCove Nerd Font', 'CaskaydiaMono Nerd Font', 'Comic Mono', 'Commit Mono', 'DejaVu Sans Mono', 'Droid Sans Mono', 'Fantasque Sans Mono', 'Fira Code', 'Fira Mono', 'FiraCode Nerd Font',
  'Geist Mono', 'Hack', 'Hack Nerd Font', 'IBM Plex Mono', 'Inconsolata', 'Input Mono', 'Intel One Mono', 'Iosevka', 'Iosevka Term', 'JetBrains Mono', 'JetBrainsMono Nerd Font', 'Julia Mono', 'Liberation Mono',
  'Maple Mono', 'Martian Mono', 'MesloLGM Nerd Font', 'MesloLGS NF', 'Monaspace Neon', 'Monocraft', 'Mononoki', 'Noto Sans Mono', 'Operator Mono', 'Recursive Mono', 'Red Hat Mono', 'Roboto Mono', 'SauceCodePro Nerd Font',
  'Source Code Pro', 'Space Mono', 'Sometype Mono', 'Ubuntu Mono', 'UbuntuMono Nerd Font', 'Victor Mono', 'Zed Mono',
];

/** How wide these words are in this font, or in the one behind it when it is not there. */
export type Measure = (words: string, font: string, behind: string) => number;
const MANY = 'mmmmmmmmmmlli1WQ@';
const WIDE = 'WWWWWWWWWW';
const THIN = 'iiiiiiiiii';
/** It is there when it makes no difference which one stands behind it. */
const isThere = (font: string, measure: Measure): boolean => measure(MANY, font, 'serif') === measure(MANY, font, 'monospace');
/** In a terminal each letter has a cell of its own, and all cells are as wide. */
const isOfOneWidth = (font: string, measure: Measure): boolean => Math.abs(measure(WIDE, font, 'serif') - measure(THIN, font, 'serif')) < 1;

/** Those on this computer. */
export const fontsHere = (measure: Measure): readonly string[] => KNOWN.filter((font) => isThere(font, measure) && isOfOneWidth(font, measure));
/** The one that stands there when nobody has chosen another one. */
export const usualFont = (measure: Measure): string => USUAL.find((font) => isThere(font, measure)) ?? USUAL[0];
/** Why this one cannot be taken; null when it can. */
export function whyNotFont(font: string, measure: Measure): string | null {
  if (!isThere(font, measure)) return `There is no font \u201C${font}\u201D on this computer.`;
  return isOfOneWidth(font, measure) ? null : `The letters of \u201C${font}\u201D are not all as wide as each other, and a terminal needs that.`;
}

/** So large that a hundredth of a letter can be seen. */
const SIZE = 72;
/** As the browser measures it. Where it cannot draw nobody knows any font. */
export function measureIn(document: Document): Measure {
  const drawing = document.createElement('canvas').getContext('2d');
  return (words, font, behind) => {
    if (drawing === null) return Number.NaN;
    drawing.font = `${SIZE}px ${JSON.stringify(font)}, ${behind}`;
    return drawing.measureText(words).width;
  };
}
