import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, Injectable, afterRenderEffect, inject, input, signal } from '@angular/core';
import { givesTheKeyboardBack } from '../look/gives-back';
import { isFirst } from '../terminals/presses';

export interface Item {
  readonly words: string;
  /** Pressed as a key it chooses this one. */
  readonly number?: number;
  readonly more?: string;
  /** It is so already. */
  readonly isOff?: boolean;
  readonly act: () => void;
}

interface Asked {
  readonly title: string;
  /** Null draws a line between two of them. */
  readonly items: readonly (Item | null)[];
  /** Below this, in the points of the screen. */
  readonly beside: DOMRect;
  /** The person has put it away with a key, and goes on where they were. */
  readonly left?: (() => void) | undefined;
}

/** What can be done with something on the board, for whoever has pressed its button. */
@Injectable()
export class Menu {
  public readonly asked = signal<Asked | null>(null);

  public ask(title: string, items: Asked['items'], beside: Element, left?: Asked['left']): void {
    this.asked.set({ title, items, beside: beside.getBoundingClientRect(), left });
  }
}

/** The largest number that is one key. */
const LAST_DIGIT = 9;
const DIGIT = /^\d$/u;
/** From the edge of the window, and from what it is about. */
const SPACE = 8;
const APART = 4;

/** The list itself. It takes the keyboard while it is there, and gives it back. */
@Component({
  selector: 'g-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p>{{ asked().title }}</p>
    @for (item of asked().items; track $index) {
      @if (item === null) { <hr> } @else {
        <button type="button" role="menuitem" [attr.aria-disabled]="item.isOff === true" (click)="isFirst($event) && choose(item)"><span class="no">{{ item.number !== undefined && item.number <= last ? item.number : '' }}</span>{{ item.words }}@if (item.more) { <em>{{ item.more }}</em> }</button>
      }
    }
  `,
  styles: `
    :host { position: fixed; z-index: 3; display: grid; min-width: 236px; max-width: 320px; max-height: calc(80vh / var(--rest)); overflow: auto; padding: 5px; border: 1px solid var(--bar); border-radius: 8px; background: var(--side); box-shadow: 0 8px 24px var(--shade-deep); }
    p { margin: 0; padding: 4px 10px 6px; overflow: hidden; color: var(--dim); font-size: 12.5px; text-overflow: ellipsis; white-space: nowrap; }
    hr { width: 100%; margin: 5px 0; border: 0; border-top: 1px solid var(--field); }
    button { display: flex; align-items: center; gap: 10px; min-height: 30px; padding: 0 10px; background: none; font: 400 14px/1.3 var(--text); text-align: left; }
    button:hover, button:focus-visible { background: var(--pick); outline: 0; }
    .no { flex: none; width: 12px; color: var(--dim); font-size: 12px; }
    em { margin-left: auto; color: var(--dim); font-size: 12.5px; font-style: normal; white-space: nowrap; }
    [aria-disabled=true] { color: var(--dim); cursor: default; }
  `,
  host: { role: 'menu', '[attr.aria-label]': 'asked().title', '(keydown)': 'pressed($event)' },
})
export class MenuList {
  public readonly asked = input.required<Asked>();
  /** How large everything is but the terminals. The points of the screen do not know of that. */
  public readonly scale = input(1);

  protected readonly last = LAST_DIGIT;
  protected readonly isFirst = isFirst;

  private readonly _menu = inject(Menu);
  private readonly _document = inject(DOCUMENT);
  private readonly _list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    givesTheKeyboardBack();
    // Also when one of its lines has led to another list.
    afterRenderEffect(() => {
      this._lay(this.asked().beside);
      this._lines().find((line) => line.ariaDisabled !== 'true')?.focus();
    });
    // This press was for the menu. Whatever lies below it does not hear of it.
    const away = (event: Event): void => {
      if (event.target instanceof Node && this._list.contains(event.target)) return;
      event.stopPropagation();
      this._menu.asked.set(null);
    };
    this._document.addEventListener('pointerdown', away, { capture: true });
    inject(DestroyRef).onDestroy(() => { this._document.removeEventListener('pointerdown', away, { capture: true }); });
  }

  protected choose({ act, isOff }: Item): void {
    if (isOff === true) return;
    this._menu.asked.set(null);
    act();
  }

  protected pressed(event: KeyboardEvent): void {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined && !['Escape', 'Tab'].includes(event.key) && !DIGIT.test(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (step !== undefined) this._go(step);
    else if (DIGIT.test(event.key)) this._chooseBy(Number(event.key));
    else {
      const { left } = this.asked();
      this._menu.asked.set(null);
      left?.();
    }
  }

  private _go(step: number): void {
    const lines = this._lines();
    lines.at((lines.indexOf(this._document.activeElement as HTMLElement) + step) % lines.length)?.focus();
  }

  private _chooseBy(number: number): void {
    const item = this.asked().items.find((one) => one?.number === number);
    if (item) this.choose(item);
  }

  private _lines(): readonly HTMLElement[] {
    return [...this._list.querySelectorAll('button')];
  }

  /** Below what it is about, or above that when there is no room. When there is none on either side it covers that, and all of it is seen. */
  private _lay({ left, top, bottom }: DOMRect): void {
    const [{ width, height }, window] = [this._list.getBoundingClientRect(), this._document.documentElement];
    const [below, above, lowest] = [bottom + APART, top - height - APART, window.clientHeight - height - SPACE];
    const covering = above >= SPACE ? above : Math.max(SPACE, lowest);
    this._list.style.left = `${Math.max(SPACE, Math.min(left, window.clientWidth - width - SPACE)) / this.scale()}px`;
    this._list.style.top = `${(below <= lowest ? below : covering) / this.scale()}px`;
  }
}
