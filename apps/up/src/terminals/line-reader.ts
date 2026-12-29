/** What comes together is read together. Nobody writes a letter and closes the window faster than that. */
const READ_AFTER_MS = 500;
/** So long after the last key it is looked for: the slowest agent has shown it seven times sooner. */
const SHOWN_WITHIN_MS = 10_000;

/** Tells whether something stands in the line of an agent that nobody has sent. What that is stays on the screen. */
export class LineReader {
  private readonly _look: () => Promise<string | null>;
  private readonly _tell: (isBegun: boolean) => void;
  private _typedAt = -SHOWN_WITHIN_MS;
  private _isBegun = false;
  private _timer: ReturnType<typeof setTimeout> | null = null;

  /** `look` brings what stands there, or null when the line is not to be seen. */
  constructor(look: () => Promise<string | null>, tell: (isBegun: boolean) => void) {
    this._look = look;
    this._tell = tell;
  }

  /** The person has pressed a key, and that may come to stand there. */
  public typed(): void {
    this._typedAt = Date.now();
    this._wait();
  }

  /** The screen is another one now. Without the person nothing comes into the line, and an agent that works moves its screen all the time. */
  public moved(): void {
    if (this._isBegun || Date.now() - this._typedAt < SHOWN_WITHIN_MS) this._wait();
  }

  public stop(): void {
    clearTimeout(this._timer ?? undefined);
    this._timer = null;
  }

  private _wait(): void {
    this._timer ??= setTimeout(() => { void this._read(); }, READ_AFTER_MS);
  }

  private async _read(): Promise<void> {
    this._timer = null;
    const line = await this._look();
    if (line === null) return;
    this._isBegun = line !== '';
    this._tell(this._isBegun);
  }
}
