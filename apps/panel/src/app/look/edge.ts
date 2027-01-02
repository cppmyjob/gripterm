import { ChangeDetectionStrategy, Component, DOCUMENT, ElementRef, inject, input, output } from '@angular/core';

/** So far an arrow pulls. */
const STEP = 40;

/** The edge of a part of the window. The mouse or the arrows pull at it, and two clicks make the part as wide as usual. */
@Component({
  selector: 'g-edge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  styles: `
    :host { position: absolute; z-index: 2; top: 0; bottom: 0; left: -3px; width: 7px; cursor: col-resize; touch-action: none; }
    :host(.right) { right: -3px; left: auto; }
    :host(:is(:hover, :focus-visible)) { background: var(--bar); outline: 0; }
  `,
  host: {
    role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', '[class.right]': 'isRight()', '[attr.aria-label]': 'label()', '[attr.aria-valuenow]': 'width()', '[attr.aria-valuemin]': 'limits().least', '[attr.aria-valuemax]': 'limits().most',
    '(pointerdown)': 'drag($event)', '(keydown.arrowLeft)': 'pull(-step)', '(keydown.arrowRight)': 'pull(step)', '(dblclick)': 'become(limits().usual)',
  },
})
export class Edge {
  public readonly label = input.required<string>();
  /** How wide that part is now. */
  public readonly width = input.required<number>();
  public readonly limits = input.required<{ readonly least: number; readonly most: number; readonly usual: number }>();
  /** The part lies to the left of it. */
  public readonly isRight = input(false);
  /** It would be so wide, as long as somebody has the edge in the hand. */
  public readonly pulled = output<number>();
  /** And so it stays. */
  public readonly letGo = output();

  protected readonly step = STEP;

  private readonly _document = inject(DOCUMENT);
  private readonly _place = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** To the right, or to the left with less than nothing. */
  protected pull(by: number): void {
    this.become(this._widthAfter(this.width(), by));
  }

  protected become(width: number): void {
    this.pulled.emit(width);
    this.letGo.emit();
  }

  protected drag(event: PointerEvent): void {
    event.preventDefault();
    const [from, wide] = [event.clientX, this.width()];
    // The whole window may be drawn larger or smaller, and the mouse does not know of that.
    const scale = this._place.getBoundingClientRect().height / this._place.offsetHeight || 1;
    const over = new AbortController();
    this._document.addEventListener('pointermove', ({ clientX }: PointerEvent) => { this.pulled.emit(this._widthAfter(wide, (clientX - from) / scale)); }, { signal: over.signal });
    for (const end of ['pointerup', 'pointercancel'] as const) {
      this._document.addEventListener(end, () => {
        over.abort();
        this.letGo.emit();
      }, { signal: over.signal });
    }
  }

  private _widthAfter(width: number, by: number): number {
    return this.isRight() ? width + by : width - by;
  }
}
