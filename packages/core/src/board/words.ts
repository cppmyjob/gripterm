import { LONGEST_LINE } from './workflow';

/** Here the words of a stage have a place for the name of the card. */
const NAME = /\{name\}/iu;
/** Half a sign that was cut through. */
const HALF = /\p{Cs}$/u;

/** The words of a stage for the agent of one card. Its name stands wherever they have a place for it: as much of a long one as there is room in the line, and nothing when it has none. */
export function saidOf(say: string, name: string): string {
  const pieces = say.split(NAME);
  const room = Math.floor((LONGEST_LINE - pieces.join('').length) / Math.max(1, pieces.length - 1));
  return pieces.join(name.trim().slice(0, Math.max(0, room)).replace(HALF, '')).trim();
}
