import { Directive, ElementRef, afterNextRender, booleanAttribute, inject, input } from '@angular/core';

/** What appears with this is where the person goes on: it takes the keys, and a field offers its text to be written over. */
@Directive({ selector: '[gFocusFirst]' })
export class FocusFirst {
  /** Not when the person is busy somewhere else. */
  public readonly gFocusFirst = input(true, { transform: booleanAttribute });

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => {
      if (!this.gFocusFirst()) return;
      nativeElement.focus();
      if (nativeElement instanceof HTMLInputElement) nativeElement.select();
    });
  }
}
