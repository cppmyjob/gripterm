import { Directive, ElementRef, afterRenderEffect, booleanAttribute, inject, input } from '@angular/core';

/** What appears with this is where the person goes on: it takes the keys, and a field offers its text to be written over. */
@Directive({ selector: '[gFocusFirst]' })
export class FocusFirst {
  /** Not while the person is busy somewhere else. When they are done there they come here. */
  public readonly gFocusFirst = input(true, { transform: booleanAttribute });

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    afterRenderEffect(() => {
      // Below something else nobody can write yet.
      if (!this.gFocusFirst() || nativeElement.closest('[inert]') !== null) return;
      nativeElement.focus();
      if (nativeElement instanceof HTMLInputElement) nativeElement.select();
    });
  }
}
