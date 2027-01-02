import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, afterRenderEffect, effect, inject, signal } from '@angular/core';
import { layBehind, layBeside } from '../../look/lay-beside';
import { Keys } from '../../look/this-system';
import { Sizes } from '../../settings/sizes';
import { isFirst } from '../../terminals/presses';
import { RemarkBox } from './remark-box';
import { Remarks } from './remarks';
import type { OnTheScreen } from './words-in';

/** What the person does with the places of a file: a button beside what they have marked there, and then a box for what they want to say about it. */
@Component({
  selector: 'g-noting',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Keys, RemarkBox],
  template: `
    @if (remarks.opened(); as opened) {
      @for (one of [opened]; track one) { <g-remark-box [opened]="one" /> }
    } @else if (marked() !== null) {
      <button type="button" class="main" title="Say something about this place. It goes to the agent together with your other notes" (mousedown)="$event.preventDefault()" (click)="isFirst($event) && remarks.begin()">Note <kbd>{{ 'Alt+C' | keys }}</kbd></button>
    }
  `,
  styles: 'button { position: fixed; z-index: 2; box-shadow: 0 4px 12px var(--shade); }',
})
export class Noting {
  protected readonly remarks = inject(Remarks);
  protected readonly isFirst = isFirst;
  /** Null while the person is still marking something. */
  protected readonly marked = signal<OnTheScreen | null>(null);

  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _document = inject(DOCUMENT);
  private _isPressed = false;
  private _later: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const [sizes, gone] = [inject(Sizes), new AbortController()];
    afterRenderEffect(() => {
      const [marked, button, text] = [this.marked(), this._button(), this._text()];
      if (button === null || marked === null || text === undefined) return;
      const { beside, free } = marked;
      // Below the words it would lie on the next row, and take the press of somebody who goes on there.
      if (!layBehind(button, { row: beside, free, end: text.right, scale: sizes.scale() })) layBeside(button, beside, sizes.scale());
    });
    // When the box has gone nothing may be marked there any more, and nobody says so.
    effect(() => { if (this.remarks.opened() === null) this._look(); });
    // Before anybody else hears of it, also of a part that is scrolled: such an event goes no further up.
    const hear = <Kind extends keyof DocumentEventMap>(kind: Kind, heard: (event: DocumentEventMap[Kind]) => void): void => { this._document.addEventListener(kind, heard, { capture: true, signal: gone.signal }); };
    hear('pointerdown', ({ target }) => { if (!(target instanceof Node && this._button()?.contains(target) === true)) this._press(true); });
    for (const kind of ['pointerup', 'pointercancel'] as const) hear(kind, () => { this._press(false); });
    for (const kind of ['selectionchange', 'scroll'] as const) hear(kind, () => { this._look(); });
    inject(DestroyRef).onDestroy(() => {
      gone.abort();
      clearTimeout(this._later);
    });
  }

  private _button(): HTMLElement | null {
    return this._host.querySelector<HTMLElement>(':scope > button');
  }

  private _press(isPressed: boolean): void {
    this._isPressed = isPressed;
    this._look();
  }

  /** The editor hears the same and has to know first what is marked in it. */
  private _look(): void {
    clearTimeout(this._later);
    this._later = setTimeout(() => {
      const marked = this._isPressed ? null : this.remarks.marked();
      this.marked.set(marked !== null && this._isInSight(marked) ? marked : null);
    });
  }

  /** It may have been scrolled away, and there is something else. */
  private _isInSight({ beside }: OnTheScreen): boolean {
    const text = this._text();
    return text !== undefined && beside.bottom >= text.top && beside.top <= text.bottom;
  }

  /** The window of the text the keyboard is in. */
  private _text(): DOMRect | undefined {
    return this._document.activeElement?.closest('g-document, g-editor')?.getBoundingClientRect();
  }
}
