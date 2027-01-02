import type { Seen } from '@gripterm/core';

/** The second one stands there when it was told to try as hard as it can. */
const SIGN = /^[\u203A\u00BB](?=\s|$)/u;
const ENDS = /^(?:\s*$|\u2500{3})/u;
/** Before what the person has sent, and before what waits there for the end of a turn. */
const SENT = /^(?:[\u203A\u00BB] |\s+\u21B3 )(?=\S)/u;

/** In which row it begins; -1 when it is not there. The sign stands before older words too, and before the answer that is chosen. But only where one writes the cursor is seen. */
const placeOfTheLine = ({ rows, cursor }: Pick<Seen, 'cursor' | 'rows'>): number => (cursor === null ? -1 : rows.findLastIndex((row, place) => place <= cursor && SIGN.test(row)));

/** The line with all its spaces; null when it asks something. */
function behindTheSign(seen: Seen): string | null {
  const { rows, written, cursor } = seen;
  const from = placeOfTheLine(seen);
  if (from === -1) return null;
  const below = rows.findIndex((row, place) => place > (cursor ?? from) && ENDS.test(row));
  return written.slice(from, below === -1 ? undefined : below).join('\n').replace(SIGN, '');
}
/** What somebody has begun to write to Codex. */
export const lineOnScreen = (seen: Seen): string | null => behindTheSign(seen)?.trim() ?? null;

/** How the last words begin that the person has sent, above the line. What they have chosen from a list there is seen as a whole. */
export const sentOnScreen = (seen: Seen): string | null => seen.rows.slice(0, Math.max(0, placeOfTheLine(seen))).findLast((row) => SENT.test(row))?.replace(SENT, '').trim() ?? null;

const plain = (words: string): string => words.replaceAll(/\s/gu, '');
/** In a narrow terminal its words are broken into rows. */
export const UNKNOWN = {
  isKeptBack: ({ rows }: Pick<Seen, 'rows'>, line: string): boolean => plain(rows.join('')).includes(plain(`Unrecognized command '${line.trim().split(/\s/u)[0]}'`)),
  // To the beginning of the line, and a space there. One stands behind the sign already.
  keys: '\u0001 ',
  isText: (seen: Seen): boolean => /^\s{2}\S/u.test(behindTheSign(seen) ?? ''),
};
