import { type Address, type Desk, keyOf } from '@gripterm/core';
import { TAKEN_UP_WITHIN_MS } from '../terminals/turns';

/**
 * Finds out which agents have stopped for good: without the answer somebody waits for, or in a
 * terminal that closes then. One that has only just got a message looks as if it had stopped,
 * until it shows that it works. So it counts only when it looks so for longer than that takes.
 */
export class Stops {
  private readonly _find: (desk: Desk) => readonly Address[];
  private readonly _tell: (terminal: Address) => void;
  private readonly _timers = new Map<string, ReturnType<typeof setTimeout>>();

  /** `find` names those that look so now. */
  constructor(find: (desk: Desk) => readonly Address[], tell: (terminal: Address) => void) {
    this._find = find;
    this._tell = tell;
  }

  /** The desk is another one now. */
  public look(desk: Desk): void {
    const now = new Map(this._find(desk).map((address) => [keyOf(address), address]));
    for (const key of this._timers.keys()) if (!now.has(key)) this._forget(key);
    for (const [key, address] of now) if (!this._timers.has(key)) this._timers.set(key, setTimeout(() => { this._forget(key); this._tell(address); }, TAKEN_UP_WITHIN_MS));
  }

  public stop(): void {
    for (const key of this._timers.keys()) this._forget(key);
  }

  private _forget(key: string): void {
    clearTimeout(this._timers.get(key));
    this._timers.delete(key);
  }
}
