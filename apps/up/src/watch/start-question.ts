import type { Flow } from './flow';

/** A program that is only starting draws something in this time. */
const STANDS_STILL_MS = 2000;
/** Whatever is on the screen by then, somebody should look at it: there may be a picture moving above a question. */
const LONG_ENOUGH_MS = 10_000;
const LOOK_EVERY_MS = 250;

/**
 * Some programs ask something before they start: is this folder to be trusted, who
 * are you. They say nothing about themselves then, and their screen stands still. One that
 * shows the line to write in asks nothing: it only takes its time.
 */
export class StartQuestion {
  private readonly _flow: Pick<Flow, 'silentMs'>;
  private readonly _shows: () => boolean;
  private readonly _asks: () => void;
  private readonly _hasItsLine: (() => Promise<boolean>) | null;
  private readonly _since = Date.now();
  private _timer: ReturnType<typeof setTimeout> | null = null;
  private _isAnswered = false;

  /** `shows`: there is something to read on the screen. The console writes before its program does, and a title is no question. */
  constructor(flow: Pick<Flow, 'silentMs'>, shows: () => boolean, asks: () => void, hasItsLine: (() => Promise<boolean>) | null = null) {
    this._flow = flow;
    this._shows = shows;
    this._asks = asks;
    this._hasItsLine = hasItsLine;
    this._look();
  }

  /** The agent has said something about itself, or has ended: there is nothing to guess any more. */
  public answered(): void {
    this._isAnswered = true;
    clearTimeout(this._timer ?? undefined);
  }

  private _look(): void {
    this._timer = setTimeout(() => {
      const still = (this._flow.silentMs ?? 0) >= STANDS_STILL_MS && this._shows();
      if (!still && Date.now() - this._since < LONG_ENOUGH_MS) this._look();
      else if (this._hasItsLine === null) this._asks();
      else void this._judge(this._hasItsLine);
    }, LOOK_EVERY_MS);
  }

  private async _judge(hasItsLine: () => Promise<boolean>): Promise<void> {
    const isOnlySlow = await hasItsLine();
    if (this._isAnswered) return;
    if (isOnlySlow) this._look();
    else this._asks();
  }
}
