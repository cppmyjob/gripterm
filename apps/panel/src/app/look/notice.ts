import { DOCUMENT, DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { CONNECTION } from '../connection/connection';

/** It may come while the person writes on already. So long it takes to read it. */
const READ_WITHIN_MS = 3000;
/** Nobody has waited for that, and there is the name of a file in it. */
const TROUBLE_READ_WITHIN_MS = 10_000;

/** Why something was not done that the person wanted at the terminal in front, or what the program could not read or write. It is there until they do the next thing. */
@Injectable()
export class Notice {
  public readonly words = signal<string | null>(null);
  private _since = 0;
  private _trouble: string | null = null;

  constructor() {
    effect(() => { if (this.words() !== null) this._since = Date.now(); });
    inject(CONNECTION).onLetter((letter) => {
      if (letter.kind !== 'trouble') return;
      this._trouble = letter.words;
      this.words.set(letter.words);
    });
    const next = (): void => { if (Date.now() - this._since >= (this.words() === this._trouble ? TROUBLE_READ_WITHIN_MS : READ_WITHIN_MS)) this.words.set(null); };
    const window = inject(DOCUMENT).defaultView;
    const gone = new AbortController();
    window?.addEventListener('pointerdown', next, { capture: true, signal: gone.signal });
    window?.addEventListener('keydown', ({ repeat }) => { if (!repeat) next(); }, { capture: true, signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
