import { type News, type TerminalState, mentionsOn, placeIn } from '@gripterm/core';

/** What comes together is read together. What goes by faster than that is not seen. */
const READ_AFTER_MS = 1000;
/** The end of a turn is read sooner too: the person may have said the next thing already, and what comes of that may push it off the screen. */
const END_AFTER_MS = 300;
/** More than one screen: a program that is not in full screen may have written further. */
const MOST_LINES = 200;
/** Whoever says nothing about itself may be working. */
const READS: ReadonlySet<TerminalState['kind']> = new Set(['unclear', 'waiting', 'working']);

/**
 * Reads the names of files off a screen while its agent works or asks: a program in full
 * screen keeps nothing that has gone by. What a person writes when it rests is none of
 * its work.
 */
export class NameReader {
  private readonly _lines: (most: number) => readonly string[];
  private readonly _tell: (words: readonly string[]) => void;
  private readonly _links = new Set<string>();
  private _reads = false;
  private _hasMoved = false;
  private _timer: ReturnType<typeof setTimeout> | null = null;

  constructor(lines: (most: number) => readonly string[], tell: (words: readonly string[]) => void) {
    this._lines = lines;
    this._tell = tell;
  }

  /** The screen is another one now. */
  public moved(): void {
    this._hasMoved = true;
    if (this._reads) this._wait();
  }

  /** A link says more than the words over it: those may be shortened. */
  public link(address: string): void {
    const place = this._reads ? placeIn(address) : null;
    if (place !== null) this._links.add(place.path);
  }

  public hear(news: News): void {
    if (news.kind === 'ended') this._read();
    if (news.kind !== 'state' || READS.has(news.state.kind) === this._reads) return;
    this._reads = !this._reads;
    if (this._reads) this._wait();
    else this._comeToRest();
  }

  public stop(): void {
    clearTimeout(this._timer ?? undefined);
    this._timer = null;
  }

  /** The last words are only coming, a few hundredths of a second after the agent has said that it rests. A look that was due sooner may fall between, so it waits for them. On a busy computer more of them may come later. */
  private _comeToRest(): void {
    this.stop();
    this._timer = setTimeout(() => {
      this._read();
      this._hasMoved = false;
      this._timer = setTimeout(() => {
        this.stop();
        if (this._hasMoved) this._read();
      }, READ_AFTER_MS - END_AFTER_MS);
    }, END_AFTER_MS);
  }

  private _wait(): void {
    this._timer ??= setTimeout(() => { this._read(); }, READ_AFTER_MS);
  }

  private _read(): void {
    this.stop();
    const words = [...this._links, ...mentionsOn(this._lines(MOST_LINES)).map(({ path }) => path)];
    this._links.clear();
    this._tell(words);
  }
}
