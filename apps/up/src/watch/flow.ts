/** Silence shorter than this is a breath between two frames. */
const QUIET_MS = 600;

type Change = 'moves' | 'quiet';

/** Whether the screen of a terminal is moving. Says so only when it begins and when it ends. */
export class Flow {
  private readonly _listeners: ((change: Change) => void)[] = [];
  private _movedAt: number | null = null;
  private _timer: ReturnType<typeof setTimeout> | null = null;

  /** For how long nothing has moved; null while nothing ever has. */
  public get silentMs(): number | null {
    return this._movedAt === null ? null : Date.now() - this._movedAt;
  }

  public onChange(listener: (change: Change) => void): void {
    this._listeners.push(listener);
  }

  public moved(): void {
    this._movedAt = Date.now();
    if (this._timer !== null) return;
    this._waitForSilence(QUIET_MS);
    this._tell('moves');
  }

  public stop(): void {
    clearTimeout(this._timer ?? undefined);
    this._timer = null;
  }

  /** One timer that looks again, instead of a new one for every piece of output. */
  private _waitForSilence(ms: number): void {
    this._timer = setTimeout(() => {
      const left = QUIET_MS - (this.silentMs ?? 0);
      if (left > 0) { this._waitForSilence(left); return; }
      this._timer = null;
      this._tell('quiet');
    }, ms);
  }

  private _tell(change: Change): void {
    for (const listener of this._listeners) listener(change);
  }
}
