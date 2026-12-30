import { DOCUMENT, DestroyRef, Injectable, effect, inject, signal } from '@angular/core';

/** It may come while the person writes on already. So long it takes to read it. */
const READ_WITHIN_MS = 3000;

/** Why something was not done that the person wanted at the terminal in front. It is there until they do the next thing. */
@Injectable()
export class Notice {
  public readonly words = signal<string | null>(null);
  private _since = 0;

  constructor() {
    effect(() => { if (this.words() !== null) this._since = Date.now(); });
    const next = (): void => { if (Date.now() - this._since >= READ_WITHIN_MS) this.words.set(null); };
    const window = inject(DOCUMENT).defaultView;
    const gone = new AbortController();
    window?.addEventListener('pointerdown', next, { capture: true, signal: gone.signal });
    window?.addEventListener('keydown', ({ repeat }) => { if (!repeat) next(); }, { capture: true, signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
