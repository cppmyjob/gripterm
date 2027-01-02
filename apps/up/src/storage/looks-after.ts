/** What somebody writes into a file by hand is seen two seconds later at most. */
const LOOKS_EVERY_MS = 1500;

/** Looks after files of the person, whether anybody sees them now or not. */
export class LooksAfter<Thing> {
  private readonly _files: { readonly look: () => Promise<readonly Thing[]> };
  private readonly _tell: (all: readonly Thing[]) => void;
  private _again: ReturnType<typeof setTimeout> | undefined;
  private _isOver = false;

  constructor(files: { readonly look: () => Promise<readonly Thing[]> }, tell: (all: readonly Thing[]) => void) {
    this._files = files;
    this._tell = tell;
  }

  /** Tells what is new there from now on. */
  public begin(): void {
    this._again = setTimeout(() => { void this._look(); }, LOOKS_EVERY_MS);
  }

  /** Somebody else has written there, and the person wants to see it before they do anything more. */
  public lookNow(): void {
    clearTimeout(this._again);
    void this._look();
  }

  public end(): void {
    this._isOver = true;
    clearTimeout(this._again);
  }

  private async _look(): Promise<void> {
    const all = await this._files.look();
    if (this._isOver) return;
    this._tell(all);
    this.begin();
  }
}
