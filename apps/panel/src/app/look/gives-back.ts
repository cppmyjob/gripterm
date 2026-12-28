import { DOCUMENT, DestroyRef, inject } from '@angular/core';
import { Attention } from './attention';

/** Whoever takes the keyboard for a while gives it back to the one who had it before, unless a file is waited for. Said while it is being made. */
export function givesTheKeyboardBack(): void {
  const document = inject(DOCUMENT);
  const attention = inject(Attention, { optional: true });
  const before = document.activeElement;
  inject(DestroyRef).onDestroy(() => { if (document.activeElement === document.body && before instanceof HTMLElement && attention?.wantsTheFile() !== true) before.focus(); });
}
