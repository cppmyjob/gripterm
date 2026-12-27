/** One window, as long as it is open. */
export interface AppWindow {
  /** Null when it was not allowed to end by itself. */
  readonly onEnd: (listener: (code: number | null) => void) => void;
  readonly close: () => void;
}

interface Options {
  readonly open: () => AppWindow;
  /** The person closed the window. */
  readonly closed: () => void;
  readonly failed: (why: string) => void;
}

const MOST_FALLS = 3;
const WITHIN_MS = 60_000;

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
    this._connected = true;
  }

  /** Somebody looks for the window and there is none to be seen. */
  public again(): void {
    this.close();
    this.start();
  }

  public close(): void {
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
