/** Lets only so many of them work at once. The others wait for their turn. */
export class Turns {
  private readonly _most: number;
  private readonly _waiting: (() => void)[] = [];
  private _busy = 0;

  constructor(most: number) {
    this._most = most;
  }

  public async take<Result>(work: () => Promise<Result>): Promise<Result> {
    if (this._busy >= this._most) await new Promise<void>((resolve) => { this._waiting.push(resolve); });
    else this._busy += 1;
    try {
      return await work();
    } finally {
      // Whoever waits goes on in this place, so that nobody who comes at this moment is quicker.
      const next = this._waiting.shift();
      if (next === undefined) this._busy -= 1;
      else next();
    }
  }
}
