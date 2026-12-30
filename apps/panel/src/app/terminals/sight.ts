import { DOCUMENT, DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { reasonShown } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { Doing } from '../look/doing';

/** The person may still have to scroll down, or to come back to the window. */
const LOOKS_EVERY_MS = 500;
/** By these somebody shows that they are there. */
const SIGNS_OF_LIFE = ['keydown', 'pointerdown', 'pointermove', 'wheel'] as const;

/** Tells the program when the person has seen how a turn has ended: the terminal is in front of them, and they have moved something since then. */
@Injectable()
export class Sight {
  /** Whether the end of the terminal in front is on the screen. Whoever draws it knows. */
  public isAtTheEnd: (() => boolean) | null = null;

  private readonly _desk = inject(Desk);
  private readonly _doing = inject(Doing);
  private readonly _document = inject(DOCUMENT);
  private readonly _isHere = signal(this._document.hasFocus());
  private readonly _unseen = computed(() => {
    const terminal = this._desk.chosen();
    return terminal !== null && reasonShown(terminal)?.kind === 'unseen' && this._isHere() && !this._doing.covered() ? terminal.call : null;
  });
  private _movedAt = 0;

  constructor() {
    this._listen();
    effect((onCleanup) => {
      if (this._unseen() === null) return;
      const clock = setInterval(() => { this._look(); }, LOOKS_EVERY_MS);
      onCleanup(() => { clearInterval(clock); });
      this._look();
    });
  }

  private _look(): void {
    const terminal = this._desk.chosen();
    const reason = terminal?.reason;
    if (terminal && reason && this._movedAt >= this._desk.began(reason) && this.isAtTheEnd?.() === true) void this._desk.ask({ kind: 'look', terminal: terminal.address });
  }

  private _listen(): void {
    const window = this._document.defaultView;
    const gone = new AbortController();
    for (const sign of SIGNS_OF_LIFE) window?.addEventListener(sign, () => { this._movedAt = Date.now(); }, { capture: true, passive: true, signal: gone.signal });
    window?.addEventListener('focus', () => { this._isHere.set(true); }, { signal: gone.signal });
    window?.addEventListener('blur', () => { this._isHere.set(false); }, { signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
