import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, input, linkedSignal } from '@angular/core';
import { FocusFirst } from '../../look/focus-first';
import { givesTheKeyboardBack } from '../../look/gives-back';
import { layBeside } from '../../look/lay-beside';
import { Sizes } from '../../settings/sizes';
import { isFirst } from '../../terminals/presses';
import { type Opened, Remarks } from './remarks';

/** Beside a place of the text: what the person says about it, to be written, to be seen, or to be changed. */
@Component({
  selector: 'g-remark-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    @if (isWritten()) {
      <textarea gFocusFirst rows="2" aria-label="What you want to say about this place" #field [value]="words()" (input)="words.set(field.value)" (keydown.enter)="enter($event)"></textarea>
      <button type="button" class="main" (click)="isFirst($event) && save()">Note it <kbd>Enter</kbd></button>
      <button type="button" class="quiet" (click)="isFirst($event) && shut()">Cancel <kbd>Esc</kbd></button>
    } @else {
      <p>{{ words() }}</p>
      @if (placed()?.lies === null) { <p role="status">This place has changed since. The agent is told so, and gets what stood there.</p> }
      @if (isOnItsWay()) { <p role="status">It waits in a message to the agent. Take that back to change it.</p> } @else {
        <button type="button" gFocusFirst (click)="isFirst($event) && isWritten.set(true)">Change</button>
        <button type="button" class="quiet" (click)="isFirst($event) && remove()">Remove</button>
      }
    }
  `,
  styles: `
    :host { position: fixed; z-index: 3; width: 330px; max-width: calc(100vw / var(--rest) - 16px); padding: 12px; border: 1px solid var(--bar); border-radius: 8px; outline: none; background: var(--side); box-shadow: 0 8px 24px var(--shade-deep); }
    textarea { display: block; width: 100%; margin-bottom: 10px; padding: 7px 10px; border: 1px solid var(--dim); border-radius: 6px; resize: vertical; background: var(--field); color: var(--ink); font: 14px/1.4 var(--text); }
    p { margin: 0 0 8px; overflow-wrap: anywhere; white-space: pre-wrap; user-select: text; }
    p[role=status] { color: var(--dim); font-size: 12.5px; }
    button + button { margin-left: 6px; }
  `,
  host: { role: 'dialog', 'aria-label': 'Your note', tabindex: '-1', '(keydown.escape)': 'leave($event)', '(focusout)': 'goesOn()' },
})
export class RemarkBox {
  public readonly opened = input.required<Opened>();

  protected readonly isFirst = isFirst;
  protected readonly placed = computed(() => this._remarks.here().find(({ remark }) => remark.id === this.opened().id) ?? null);
  /** What is there already is only to be seen first. */
  protected readonly isWritten = linkedSignal(() => this.opened().id === null);
  /** What is begun here stays when the note is found somewhere else in the text. It makes way only for other words that were written down. */
  protected readonly words = linkedSignal(() => this._written());
  protected readonly isOnItsWay = computed(() => { const { id } = this.opened(); return id !== null && this._remarks.onTheirWay().has(id); });

  private readonly _written = computed(() => this.placed()?.remark.words ?? '');
  private readonly _remarks = inject(Remarks);
  private readonly _document = inject(DOCUMENT);
  private readonly _box = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private _isOver = false;

  constructor() {
    const sizes = inject(Sizes);
    givesTheKeyboardBack();
    afterRenderEffect(() => {
      this.isWritten();
      layBeside(this._box, this.opened().beside, sizes.scale());
      // Whatever can be pressed in it takes the keyboard. When there is nothing, Escape is heard here all the same.
      if (!this._hasKeyboard()) this._box.focus();
    });
    effect(() => { this._remarks.isBegun.set(this.isWritten() && this.words().trim() !== this._written()); });
    inject(DestroyRef).onDestroy(() => {
      this._keep();
      this._remarks.isBegun.set(false);
      // The board has taken its place. It is not to come back empty, and take the next words of the person.
      if (this._remarks.opened() === this.opened()) this._remarks.opened.set(null);
    });
  }

  protected enter(event: Event): void {
    const { isComposing, shiftKey } = event as KeyboardEvent;
    if (isComposing || shiftKey) return;
    event.preventDefault();
    this.save();
  }

  protected save(): void {
    this._keep();
    this.shut();
  }

  protected remove(): void {
    this.shut();
    this._remarks.write(this.opened(), '');
  }

  protected shut(): void {
    this._isOver = true;
    if (this._remarks.opened() === this.opened()) this._remarks.opened.set(null);
  }

  /** The file stays. */
  protected leave(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.shut();
  }

  /** Whoever goes on with something else has said here what they wanted to say. Another window may have the keyboard only for a while. */
  protected goesOn(): void {
    setTimeout(() => { if (!this._isOver && !this._hasKeyboard()) this.save(); });
  }

  private _hasKeyboard(): boolean {
    return this._box.contains(this._document.activeElement);
  }

  /** Nothing is written down for somebody who has only looked at it, or has written nothing. */
  private _keep(): void {
    const isSomething = !this._isOver && this.isWritten() && (this.opened().id !== null || this.words().trim() !== '');
    this._isOver = true;
    if (isSomething) this._remarks.write(this.opened(), this.words());
  }
}
