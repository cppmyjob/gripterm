/** One window, as long as it is open. */
export interface AppWindow {
  /** Null when it was not allowed to end by itself. */
  readonly onEnd: (listener: (code: number | null) => void) => void;
  readonly close: () => void;
  /** Brings it before all others, and says whether it stands there now. Left out where only the person may do that. */
  readonly comes?: () => Promise<boolean>;
  /** The browser would live on without its window, and does not tell when that is closed. Left out where it ends with it. */
  readonly saysNothing?: () => boolean;
}

interface Options {
  readonly open: () => AppWindow;
  /** The person closed the window. */
  readonly closed: () => void;
  readonly failed: (why: string) => void;
}

const MOST_FALLS = 3;
const WITHIN_MS = 60_000;
/** A page that is loaded again is back long before that. */
const GONE_AFTER_MS = 10_000;

/**
 * Keeps the window open until the person closes it.
 *
 * Closing it stops every agent, so a browser that has only fallen must not look
 * like a person who has closed the window.
 */
export class WindowKeeper {
  private readonly _options: Options;
  private _window: AppWindow | null = null;
  private _connected = false;
  private _falls: readonly number[] = [];
  private _gone: ReturnType<typeof setTimeout> | undefined;

  constructor(options: Options) {
    this._options = options;
  }

  public start(): void {
    const window = this._options.open();
    this._window = window;
    window.onEnd((code) => { if (window === this._window) this._ended(code); });
  }

  /** The page in the window has come. */
  public connected(): void {
    clearTimeout(this._gone);
    this._connected = true;
  }

  /** It has gone. Where nobody says why, one that does not come back was closed by the person. */
  public left(): void {
    clearTimeout(this._gone);
    if (this._window?.saysNothing?.() !== true) return;
    this._gone = setTimeout(() => { this.close(); this._options.closed(); }, GONE_AFTER_MS);
  }

  /** Somebody looks for the window. When there is none to be seen another one opens. Answers whether the one that is there stands before all others now. */
  public async comes(isThere: boolean): Promise<boolean> {
    if (isThere) return await this._window?.comes?.() ?? false;
    this.close();
    this.start();
    return false;
  }

  public close(): void {
    clearTimeout(this._gone);
    const window = this._window;
    this._window = null;
    window?.close();
  }

  private _ended(code: number | null): void {
    this._window = null;
    if (!this._connected) { this._options.failed('The window did not open.'); return; }
    if (code === 0) { this._options.closed(); return; }
    const now = Date.now();
    this._falls = [...this._falls.filter((then) => now - then < WITHIN_MS), now];
    if (this._falls.length > MOST_FALLS) this._options.failed('The window falls again and again.');
    else this.start();
  }
}
