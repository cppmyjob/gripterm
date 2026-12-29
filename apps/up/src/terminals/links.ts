import type { Link } from '@gripterm/protocol';

/** What was written longer ago has left the screen. */
const MOST = 500;
/** An agent that draws only what has changed writes a piece of a link now and then. Such a piece may stand anywhere. */
const SHORTEST = 3;
/** No screen has room for more in a row. A program that forgets to end its link must not fill the memory. */
const LONGEST = 1000;
/** What a program says to its terminal between the signs it writes: some words, a letter with numbers before it, or anything else. */
// eslint-disable-next-line no-control-regex -- the first sign of all of it is one
const SAID = /\u001B\](?<words>[^\u0007\u001B]*)(?:\u0007|\u001B\\)|\u001B\[(?<numbers>[\x30-\x3F]*)[\x20-\x2F]*(?<letter>[\x40-\x7E])|\u001B[PX^_][^\u001B]*\u001B\\|\u001B[\x20-\x2F]*[\x30-\x7E]|\p{Cc}/gu;
/** Its number, and what stands before the address. */
const LINK = /^8;[^;]*;/u;
const OPENS_A_LINK = '\u001B]8;';
const TO_THE_RIGHT = 'C';
const COLOURS = 'm';

/**
 * Where the words of a screen lead that a program has made links. A picture of the screen has only the words.
 *
 * They are taken from what is written, and not from the screen: the console of Windows begins
 * a link before the cursor is there and ends it when the cursor has gone on, so whatever
 * stands between those two places would become a part of it.
 */
export class Links {
  private readonly _all = new Map<string, Link>();
  /** Where the one leads that is being written; empty between two of them. */
  private _address = '';
  private _words = '';

  public get all(): readonly Link[] {
    return [...this._all.values()];
  }

  /** Only whole pieces, see `Pieces`. */
  public read(piece: string): void {
    // Most of what comes has nothing to do with links, and a heavy stream should not wait for that.
    if (this._address === '' && !piece.includes(OPENS_A_LINK)) return;
    let from = 0;
    for (const { 0: said, index, groups = {} } of piece.matchAll(SAID)) {
      this._write(piece.slice(from, index));
      from = index + said.length;
      this._hear(groups);
    }
    this._write(piece.slice(from));
  }

  private _hear({ words, numbers, letter }: Readonly<Partial<Record<string, string>>>): void {
    if (words !== undefined) this._follow(words);
    // What stands there already is not written once more, and that is a space for the most part.
    else if (letter === TO_THE_RIGHT) this._write(' '.repeat(Math.min(Number(numbers) || 1, LONGEST)));
    // Any other step leads somewhere else.
    else if (letter !== COLOURS) this._keep();
  }

  private _follow(words: string): void {
    if (!LINK.test(words)) return;
    this._keep();
    this._address = words.replace(LINK, '');
  }

  private _write(text: string): void {
    if (this._address !== '') this._words = `${this._words}${text}`.slice(0, LONGEST);
  }

  private _keep(): void {
    const words = this._words.trim();
    this._words = '';
    if (words.length < SHORTEST) return;
    const key = `${words}\n${this._address}`;
    this._all.delete(key);
    this._all.set(key, { words, address: this._address });
    for (const [oldest] of [...this._all].slice(0, Math.max(0, this._all.size - MOST))) this._all.delete(oldest);
  }
}
