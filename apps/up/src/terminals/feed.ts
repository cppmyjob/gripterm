import type { ScreenPart, Size } from '@gripterm/protocol';
import type { Screen } from './screen';

/** So many characters of the stream may be on their way. More than a page on this computer ever leaves undrawn. */
export const MOST_BEHIND = 200_000;
const CAUGHT_UP = 20_000;
/** Pieces that come within this time travel together. The first one never waits: it may be the echo of a key. */
const TOGETHER_MS = 10;

/**
 * One terminal for one page that looks at it: a picture first, then the stream.
 *
 * A page that falls behind gets nothing until it has caught up, and then a new
 * picture. So a slow page never slows down the program behind the terminal.
 */
export class Feed {
  private readonly _screen: Pick<Screen, 'picture'>;
  private readonly _send: (part: ScreenPart) => void;

  private _state: 'behind' | 'drawing' | 'live' | 'over' = 'drawing';
  /** What came after the picture was asked for and is not in it. */
  private _afterPicture: ScreenPart[] = [];
  private _behind = 0;
  private _waiting = '';
  private _timer: ReturnType<typeof setTimeout> | null = null;
  private _sentAt = -Infinity;

  constructor(screen: Pick<Screen, 'picture'>, send: (part: ScreenPart) => void) {
    this._screen = screen;
    this._send = send;
    this._draw();
  }

  /** The next piece of the stream. */
  public more(text: string): void {
    if (this._state === 'drawing') this._afterPicture.push({ kind: 'more', text });
    if (this._state !== 'live') return;
    this._waiting += text;
    if (this._timer !== null) return;
    const wait = this._sentAt + TOGETHER_MS - Date.now();
    if (wait <= 0) this._flush();
    else this._timer = setTimeout(() => { this._flush(); }, wait);
  }

  /** From here on the stream is written for another size. */
  public size(size: Size): void {
    if (this._state === 'drawing') this._afterPicture.push({ kind: 'size', size });
    if (this._state !== 'live') return;
    this._flush();
    this._send({ kind: 'size', size });
  }

  /** The page has drawn so many characters of the stream. */
  public seen(chars: number): void {
    this._behind = Math.max(0, this._behind - chars);
    if (this._state === 'behind' && this._behind <= CAUGHT_UP) this._draw();
  }

  public stop(): void {
    this._state = 'over';
    this._forget();
  }

  private _draw(): void {
    this._state = 'drawing';
    this._behind = 0;
    this._screen.picture(({ text, size }) => {
      if (this._state === 'over') return;
      this._state = 'live';
      this._send({ kind: 'whole', text, size });
      const after = this._afterPicture;
      this._afterPicture = [];
      for (const part of after) {
        if (part.kind === 'size') this.size(part.size);
        else this.more(part.text);
      }
    });
  }

  private _flush(): void {
    const text = this._waiting;
    this._forget();
    if (text === '') return;
    this._sentAt = Date.now();
    this._behind += text.length;
    this._send({ kind: 'more', text });
    if (this._behind > MOST_BEHIND) this._state = 'behind';
  }

  private _forget(): void {
    this._waiting = '';
    clearTimeout(this._timer ?? undefined);
    this._timer = null;
  }
}
