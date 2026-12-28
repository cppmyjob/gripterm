import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';

/** Why something was not done that the person wanted at the terminal in front. It is there until they do the next thing. */
@Injectable()
export class Notice {
  public readonly words = signal<string | null>(null);

  constructor() {
    const window = inject(DOCUMENT).defaultView;
    const gone = new AbortController();
    window?.addEventListener('pointerdown', () => { this.words.set(null); }, { capture: true, signal: gone.signal });
    window?.addEventListener('keydown', ({ repeat }) => { if (!repeat) this.words.set(null); }, { capture: true, signal: gone.signal });
    inject(DestroyRef).onDestroy(() => { gone.abort(); });
  }
}
