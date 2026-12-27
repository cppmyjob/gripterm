const ESC = '\u001B';
const BELL = '\u0007';
/** What follows the first sign when nothing has ended yet: nothing at all, a command without its letter, a set without its name. */
const COMMAND_NOT_ENDED = /^(?:\[[\x30-\x3F]*)?[\x20-\x2F]*$/u;
/** Titles, links, the clipboard. A bell or `ESC \` ends them. */
const OPENS_A_STRING = /^[\]PX^_]/u;
const HALF_A_SIGN = /[\uD800-\uDBFF]$/;
/** Longer than any title or link. What goes on longer is let through as it is. */
const LONGEST_REST = 65_536;

const hasNotEnded = (afterEscape: string): boolean => COMMAND_NOT_ENDED.test(afterEscape) || (OPENS_A_STRING.test(afterEscape) && !afterEscape.includes(BELL));

/** Where the part that can be drawn on its own ends. */
function endOfWhole(text: string): number {
  let end = HALF_A_SIGN.test(text) ? text.length - 1 : text.length;
  for (;;) {
    const start = end === 0 ? -1 : text.lastIndexOf(ESC, end - 1);
    if (start === -1 || !hasNotEnded(text.slice(start + 1, end))) return end;
    // Before a lone first sign there may be the string it was going to end.
    end = start;
  }
}

/**
 * Cuts the output of a program only between whole sequences.
 *
 * A picture of the screen is taken between two pieces. If the first one ended in
 * the middle of a sequence, whoever gets the picture would see the rest of that
 * sequence as text.
 */
export class Pieces {
  private _rest = '';

  /** What can be drawn now. The rest waits for its end. */
  public push(text: string): string {
    const all = this._rest + text;
    const end = endOfWhole(all);
    if (all.length - end > LONGEST_REST) {
      this._rest = '';
      return all;
    }
    this._rest = all.slice(end);
    return all.slice(0, end);
  }
}
