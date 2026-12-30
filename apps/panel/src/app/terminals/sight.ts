import { DOCUMENT, DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { type Address, sameAddress } from '@gripterm/core';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { Doing } from '../look/doing';

const same = (one: Address | null, other: Address | null): boolean => one === other || (one !== null && other !== null && sameAddress(one, other));

/** Tells the program which terminal the person has before them: the one they have chosen, in a window that is in front, with nothing over it. */
@Injectable()
export class Sight {
  private readonly _desk = inject(Desk);
  private readonly _doing = inject(Doing);
  private readonly _connection = inject(CONNECTION);
  private readonly _document = inject(DOCUMENT);
  private readonly _isHere = signal(this._document.hasFocus());
  /** With Alt held they go through the list, and what they pass by they have not seen. */
  private readonly _isPassing = signal(false);
  private readonly _inView = computed(() => (this._isHere() && !this._isPassing() && !this._doing.covered() ? this._desk.chosen()?.address ?? null : null), { equal: same });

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
      this._isPassing.set(false);
    }, { signal: gone.signal });
    for (const kind of ['keydown', 'keyup'] as const) window?.addEventListener(kind, ({ key }) => { if (key === 'Alt') this._isPassing.set(kind === 'keydown'); }, { capture: true, signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
