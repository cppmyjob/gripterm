/** What comes together is read together. Nobody writes a letter and closes the window faster than that. */
const READ_AFTER_MS = 500;
/** An agent moves its cursor about while it draws, and then the line is hidden, or older words are taken for it. The next moment it is there again. */
const AGAIN_AFTER_MS = 100;
/** So long after the last key it is looked for: the slowest agent has shown it seven times sooner. */
const SHOWN_WITHIN_MS = 10_000;
/** And so long after Enter it has taken the words out of the line, if it has taken them at all. */
const SENT_WITHIN_MS = 3000;

/** Tells whether something stands in the line of an agent that nobody has sent. What that is stays on the screen. */
export class LineReader {
  private readonly _look: () => Promise<string | null>;
  private readonly _tell: (isBegun: boolean) => void;
  private _typedAt = -SHOWN_WITHIN_MS;
  /** Enter was the last key. */
  private _isSent = false;
  private _isBegun = false;
  private _isOver = false;
  private _timer: ReturnType<typeof setTimeout> | null = null;

  /** `look` brings what stands there, or null when the line is not to be seen. */
  constructor(look: () => Promise<string | null>, tell: (isBegun: boolean) => void) {
    this._look = look;
    this._tell = tell;
  }

  /** The person has pressed a key, and that may come to stand there. */
  public typed(): void {
    this._typedAt = Date.now();
    this._isSent = false;
    this._wait();
  }

  /** They have pressed Enter. The line gets empty, and without another key nothing comes into it. */
  public sent(): void {
    this.typed();
    this._isSent = true;
    if (this._isBegun) void this._leave();
  }

  /** The screen is another one now. Without the person nothing comes into the line, and an agent that works moves its screen all the time. */
  public moved(): void {
    if (this._isBegun || this._isExpected()) this._wait();
  }

  public stop(): void {
    this._isOver = true;
    this._forget();
  }

  /** Whoever goes to another terminal now is not to hear that something here is not sent. At a question that lies over the line Enter sends nothing. */
  private async _leave(): Promise<void> {
    if (await this._look() !== null && !this._isOver) this._tell(false);
  }

  private _isExpected(): boolean {
    return Date.now() - this._typedAt < SHOWN_WITHIN_MS;
  }

  private _forget(): void {
    clearTimeout(this._timer ?? undefined);
    this._timer = null;
  }

  private _wait(ms = READ_AFTER_MS): void {
    this._timer ??= setTimeout(() => { void this._read(); }, ms);
  }

  private async _read(): Promise<void> {
    this._timer = null;
    const line = await this._look();
    if (this._isOver) return;
    if (line !== null) this._isBegun = line !== '';
    if (this._isSent) this._follow(line);
    const isOnItsWay = this._isSent && this._isBegun && Date.now() - this._typedAt < SENT_WITHIN_MS;
    if (line !== null && !isOnItsWay) this._tell(this._isBegun);
  }

  /** After Enter the line is looked at until it is empty, and then no more. An answer that is only half drawn may look like words in it. */
  private _follow(line: string | null): void {
    // Somebody may have wanted another look while this one was under way.
    this._forget();
    if (line === '') this._typedAt = -SHOWN_WITHIN_MS;
    else if (this._isExpected()) this._wait(AGAIN_AFTER_MS);
  }
}
