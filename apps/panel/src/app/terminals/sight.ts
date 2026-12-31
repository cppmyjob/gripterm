import { DOCUMENT, DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { type Address, sameAddress } from '@gripterm/core';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { Doing } from '../look/doing';
import { isHeld } from '../look/this-system';

const same = (one: Address | null, other: Address | null): boolean => one === other || (one !== null && other !== null && sameAddress(one, other));

/** Tells the program which terminal the person has before them: the one they have chosen, in a window that is in front, with nothing over it. */
@Injectable()
export class Sight {
  private readonly _desk = inject(Desk);
  private readonly _doing = inject(Doing);
  private readonly _connection = inject(CONNECTION);
  private readonly _document = inject(DOCUMENT);
  private readonly _isHere = signal(this._document.hasFocus());
  private readonly _now = computed(() => (this._isHere() && !this._doing.covered() ? this._desk.chosen()?.address ?? null : null), { equal: same });
  /** With Alt held they go through the list, and what they pass by they have not seen. The one they were at when they pressed it stays before them. Undefined while it is not held. */
  private readonly _from = signal<Address | null | undefined>(undefined);
  private readonly _inView = computed(() => { const [from, now] = [this._from(), this._now()]; return from === undefined || same(from, now) ? now : null; }, { equal: same });

  constructor() {
    this._listen();
    // A program that comes back knows nothing about this page.
    effect(() => { if (this._connection.open()) this._connection.send({ kind: 'view', terminal: this._inView() }); });
  }

  private _listen(): void {
    const window = this._document.defaultView;
    const gone = new AbortController();
    window?.addEventListener('focus', () => { this._isHere.set(true); }, { signal: gone.signal });
    window?.addEventListener('blur', () => {
      this._isHere.set(false);
      // Alt may be let go in the other window.
      this._from.set(undefined);
    }, { signal: gone.signal });
    // A key that is held is pressed again and again.
    window?.addEventListener('keydown', ({ key, repeat }) => { if (isHeld(key) && !repeat && this._from() === undefined) this._from.set(this._now()); }, { capture: true, signal: gone.signal });
    window?.addEventListener('keyup', ({ key }) => { if (isHeld(key)) this._from.set(undefined); }, { capture: true, signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
