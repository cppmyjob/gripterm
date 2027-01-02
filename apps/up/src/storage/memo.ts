const AGAIN_AFTER_MS = 5000;
const COMPLAINS_AFTER_MS = 60_000;

interface Late {
  readonly since: number;
  readonly why: unknown;
}

/**
 * Writes something down whenever it has changed. A disk that refuses costs what was to be
 * remembered, not the agents: it is asked again and again. The person hears of it when that
 * has not worked for a minute, or when there is no time left.
 */
export class Memo<Thing> {
  private readonly _what: string;
  private readonly _file: { readonly write: (thing: Thing) => void };
  private readonly _complain: (words: string) => void;
  private readonly _caughtUp: () => void;
  private _late: Late | null = null;
  private _isSaid = false;
  private _again: ReturnType<typeof setTimeout> | undefined;

  /** `caughtUp` hears that something was written after all that the disk had refused. */
  constructor(what: string, file: { readonly write: (thing: Thing) => void }, complain: (words: string) => void, caughtUp: () => void = () => undefined) {
    this._what = what;
    this._file = file;
    this._complain = complain;
    this._caughtUp = caughtUp;
  }

  /** What it was given last is not on the disk yet. */
  public get isLate(): boolean {
    return this._late !== null;
  }

  public write(thing: Thing): void {
    clearTimeout(this._again);
    try {
      this._file.write(thing);
      this._late = null;
      this._isSaid = false;
    } catch (error) {
      this._late = { since: this._late?.since ?? Date.now(), why: error };
      if (Date.now() - this._late.since >= COMPLAINS_AFTER_MS) this._say(this._late);
      this._again = setTimeout(() => {
        this.write(thing);
        if (!this.isLate) this._caughtUp();
      }, AGAIN_AFTER_MS);
    }
  }

  /** Nobody tries again after this. */
  public end(): void {
    clearTimeout(this._again);
    if (this._late !== null) this._say(this._late);
  }

  private _say({ why }: Late): void {
    if (!this._isSaid) this._complain(`${this._what} could not be written: ${String(why)}`);
    this._isSaid = true;
  }
}
