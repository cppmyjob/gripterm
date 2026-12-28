import { Change, presentableDiff } from '@codemirror/merge';
import { diffArrays } from 'diff';

/** Two texts with little in common would keep the page busy for seconds. After that they are simply different. */
const LONGEST_MS = 400;
/** So many signs in one place are compared one by one. In a larger place whole lines are enough. */
const MOST_COMPARED = 4000;

const lengthOf = (lines: readonly string[]): number => lines.reduce((sum, line) => sum + line.length, 0);
/** Each line with its end. */
const linesOf = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/gu) ?? [];

/** The signs that differ in one place of both texts. */
function inside(before: string, now: string, atA: number, atB: number): readonly Change[] {
  if (before === '' || now === '' || before.length + now.length > MOST_COMPARED) return [new Change(atA, atA + before.length, atB, atB + now.length)];
  return presentableDiff(before, now).map(({ fromA, toA, fromB, toB }) => new Change(fromA + atA, toA + atA, fromB + atB, toB + atB));
}

/**
 * What differs between two texts: the lines first, and the signs only in lines that
 * differ. The library compares the signs of the whole text, and gives up on one that is
 * long: five changed words in two thousand lines were one change from the first to the last.
 */
export function byLines(before: string, now: string, longestMs = LONGEST_MS): readonly Change[] {
  const parts = diffArrays(linesOf(before), linesOf(now), { timeout: longestMs });
  if (parts === undefined) return [new Change(0, before.length, 0, now.length)];
  const changes: Change[] = [];
  let [atA, atB, gone, come] = [0, 0, 0, 0];
  // What came in the place of what went stands right beside it, so a place ends only with a line that is the same.
  const close = (): void => {
    if (gone + come > 0) changes.push(...inside(before.slice(atA, atA + gone), now.slice(atB, atB + come), atA, atB));
    [atA, atB, gone, come] = [atA + gone, atB + come, 0, 0];
  };
  for (const { value, added, removed } of parts) {
    const length = lengthOf(value);
    if (added) come += length;
    else if (removed) gone += length;
    else { close(); atA += length; atB += length; }
  }
  close();
  return changes;
}
