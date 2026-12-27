import type { Flow } from './flow';

/** A program that is only starting draws something in this time. */
const STANDS_STILL_MS = 2000;
/** Whatever is on the screen by then, somebody should look at it: there may be a picture moving above a question. */
const LONG_ENOUGH_MS = 10_000;
const LOOK_EVERY_MS = 250;

/**
 * Some programs ask something before they start: is this folder to be trusted, who
 * are you. They say nothing about themselves then, and their screen stands still.
 */
export class StartQuestion {
  private readonly _flow: Pick<Flow, 'silentMs'>;
  private readonly _shows: () => boolean;
  private readonly _asks: () => void;
  private readonly _since = Date.now();
  private _timer: ReturnType<typeof setTimeout> | null = null;

  /** `shows`: there is something to read on the screen. The console writes before its program does, and a title is no question. */
  constructor(flow: Pick<Flow, 'silentMs'>, shows: () => boolean, asks: () => void) {
    this._flow = flow;
    this._shows = shows;
    this._asks = asks;
    this._look();
  }

  /** The agent has said something about itself, or has ended: there is nothing to guess any more. */
  public answered(): void {
    clearTimeout(this._timer ?? undefined);
  }

  private _look(): void {
    this._timer = setTimeout(() => {
      const still = (this._flow.silentMs ?? 0) >= STANDS_STILL_MS && this._shows();
      if (still || Date.now() - this._since >= LONG_ENOUGH_MS) this._asks();
      else this._look();
    }, LOOK_EVERY_MS);
  }
}
