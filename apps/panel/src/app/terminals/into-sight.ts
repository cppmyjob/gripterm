import { Directive, ElementRef, afterRenderEffect, inject, input } from '@angular/core';

/** The chosen one of a list that has less room than it needs is brought into sight. */
@Directive({ selector: '[gIntoSight]' })
export class IntoSight {
  public readonly gIntoSight = input.required<boolean>();

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    afterRenderEffect(() => { if (this.gIntoSight()) nativeElement.scrollIntoView({ block: 'nearest' }); });
  }
}
