import { type Address, keyOf } from '@gripterm/core';

const AT_ONCE = 2;
/** One that has not said a word by then may be asking something, and the others should not wait for the answer. */
const LONGEST_START_MS = 10_000;

/** Those whose programs are started again, a few at a time. They are "starting" on the desk already, and wait for their turn. */
export class StartQueue {
  private readonly _waiting: Address[] = [];
  /** Those being started, and how each of them stops being one. */
  private readonly _starting = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly _start: (terminal: Address) => boolean;
  private _isOpen = false;

  /** `start` says whether there was anything to start. */
  constructor(start: (terminal: Address) => boolean) {
    this._start = start;
  }

  public push(terminal: Address): void {
    this._waiting.push(terminal);
  }

  /** It is known now how big they have to be. */
  public open(): void {
    this._isOpen = true;
    this.next();
  }

  public next(): void {
    while (this._isOpen && this._starting.size < AT_ONCE) {
      const next = this._waiting.shift();
      if (next === undefined) return;
      const key = keyOf(next);
      this._starting.set(key, setTimeout(() => { this.started(key); }, LONGEST_START_MS));
      if (!this._start(next)) this.started(key);
    }
  }

  /** Its place is free: it has said something, or has gone, or has been silent for too long. */
  public started(key: string): void {
    clearTimeout(this._starting.get(key));
    if (this._starting.delete(key)) this.next();
  }

  /** Nobody is started any more. */
  public stop(): void {
    this._isOpen = false;
    for (const timer of this._starting.values()) clearTimeout(timer);
  }
}
