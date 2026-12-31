import { DOCUMENT, DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { type Address, keyOf } from '@gripterm/core';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { Doing } from '../look/doing';
import { Replies } from './replies';

/** Whoever has done nothing for so long has taken their hands away. */
const RESTS_AFTER_MS = 5000;
const same = (one: readonly Address[], other: readonly Address[]): boolean => one.map(keyOf).join(' ') === other.map(keyOf).join(' ');

/**
 * Tells the program at which terminals the person is in the middle of something it does not
 * hear of: they scroll or mark something there, write its name, a note or words for its agent
 * below a file, or are asked whether to close it. Such a one does not close by itself.
 */
@Injectable()
export class Hands {
  private readonly _connection = inject(CONNECTION);
  private readonly _desk = inject(Desk);
  private readonly _doing = inject(Doing);
  private readonly _replies = inject(Replies);
  private readonly _isBusy = signal(false);
  private readonly _held = computed<readonly Address[]>(() => {
    const now = this._doing.now();
    // On the board the mouse is busy with cards, and not with the terminal that lies below.
    const isAtWork = (this._isBusy() && !this._doing.onBoard()) || (now !== null && now !== 'new');
    const begun = this._replies.begun();
    return this._desk.terminals().filter((one) => one.closes !== null && (begun.includes(one) || (isAtWork && one === this._desk.chosen()))).map(({ address }) => address);
  }, { equal: same });
  private _rest: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const gone = new AbortController();
    const busy = (): void => {
      this._isBusy.set(true);
      clearTimeout(this._rest);
      this._rest = setTimeout(() => { this._isBusy.set(false); }, RESTS_AFTER_MS);
    };
    for (const act of ['keydown', 'pointerdown', 'wheel']) inject(DOCUMENT).defaultView?.addEventListener(act, busy, { capture: true, passive: true, signal: gone.signal });
    // A program that comes back knows nothing about this page.
    effect(() => { if (this._connection.open()) this._connection.send({ kind: 'hold', terminals: this._held() }); });
    inject(DestroyRef).onDestroy(() => { gone.abort(); clearTimeout(this._rest); });
  }
}
