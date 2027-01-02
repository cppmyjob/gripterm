import type { Colour } from '@gripterm/core';
import { SETI } from './seti-table';

interface Icon {
  /** A sign of the font that has nothing but icons. */
  readonly sign: string;
  /** Made for a dark editor. Null when it has none of its own. */
  readonly colour: Colour | null;
}

const HEXADECIMAL = 16;

/** By the ending of a name, or by a whole name with a sign of equality before it. */
const icons = new Map(SETI.trim().split('\n').flatMap((line) => {
  const [place = '', colour, ...names] = line.split(' ');
  const icon: Icon = { sign: String.fromCodePoint(Number.parseInt(place, HEXADECIMAL)), colour: `#${colour}` };
  return names.map((name) => [name, icon] as const);
}));
const USUAL: Icon = { sign: '\uE023', colour: null };

/** The icon of a file: by its whole name, or by the longest ending that is known. */
export function iconOf(name: string): Icon {
  const small = name.toLowerCase();
  const known = icons.get(`=${small}`);
  if (known !== undefined) return known;
  for (let point = small.indexOf('.'); point !== -1; point = small.indexOf('.', point + 1)) {
    const icon = icons.get(small.slice(point + 1));
    if (icon !== undefined) return icon;
  }
  return USUAL;
}
