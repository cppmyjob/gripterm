import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, signal } from '@angular/core';
import { CONNECTION } from '../connection/connection';
import { FocusFirst } from '../look/focus-first';
import { fontsHere, measureIn, usualFont, whyNotFont } from '../look/letters';
import { isFirst } from '../terminals/presses';
import { Sizes } from './sizes';

/** The font of the terminals. Those of this computer stand in a list, and any other one is called by its name. */
@Component({
  selector: 'g-font-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <label for="font">Terminal font</label>
    @if (isWritten()) {
      <input #name id="font" gFocusFirst autocomplete="off" spellcheck="false" placeholder="Its name" (keydown.enter)="take(name.value)"><button type="button" (click)="isFirst($event) && take(name.value)">Use it</button>
    } @else {
      <select #list id="font" (change)="choose(list)">
        @for (one of fonts(); track one) { <option [value]="one" [selected]="one === now()">{{ one }}</option> }
        <option value="">Another one…</option>
      </select>
    }
    @if (why(); as words) { <p role="status">{{ words }}</p> }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    label { flex: 1; }
    select, input { width: 190px; height: 30px !important; padding: 0 8px !important; border: 1px solid var(--dim); border-radius: 6px; background: var(--field); color: var(--ink); font: 14px var(--text); }
    input { width: 150px; }
    p { flex: 1 0 100%; margin: 0; color: var(--ink); font-size: 12.5px; }
  `,
})
export class FontRow {
  protected readonly isFirst = isFirst;
  /** The person calls it by its name. */
  protected readonly isWritten = signal(false);
  protected readonly now = computed(() => this._sizes.now()?.font ?? this._usual);
  protected readonly fonts = computed(() => { const now = this.now(); return this._here.includes(now) ? this._here : [now, ...this._here]; });
  /** Why it is not taken, or not seen. */
  protected readonly why = computed(() => {
    const refused = this._refused();
    if (refused !== null) return refused;
    const [font, why] = [this._sizes.now()?.font, this._whyNot(this.now())];
    return font === undefined || why === null ? null : `${why} The text stands in ${this._usual}.`;
  });

  private readonly _sizes = inject(Sizes);
  private readonly _connection = inject(CONNECTION);
  private readonly _measure = measureIn(inject(DOCUMENT));
  private readonly _usual = usualFont(this._measure);
  private readonly _here = fontsHere(this._measure);
  private readonly _refused = signal<string | null>(null);

  protected choose(list: HTMLSelectElement): void {
    this.isWritten.set(list.value === '');
    if (list.value !== '') this._become(list.value);
  }

  protected take(words: string): void {
    const font = words.trim().replaceAll(/^["']|["']$/gu, '');
    const why = font === '' ? null : this._whyNot(font);
    this._refused.set(why);
    if (why !== null) return;
    this.isWritten.set(false);
    if (font !== '') this._become(font);
  }

  private _become(font: string): void {
    this._refused.set(null);
    this._connection.send({ kind: 'look', font: font === this._usual ? null : font });
  }

  private _whyNot(font: string): string | null {
    return whyNotFont(font, this._measure);
  }
}
