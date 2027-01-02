import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { DIALS } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { FocusFirst } from '../look/focus-first';
import { givesTheKeyboardBack } from '../look/gives-back';
import { FontRow } from './font-row';
import { MakeTheme } from './make-theme';
import { Sizes } from './sizes';
import { type Making, Themes } from './themes';

interface Row {
  readonly name: keyof typeof DIALS;
  readonly words: string;
  readonly unit: string;
}

const ROWS: readonly Row[] = [
  { name: 'terminalText', words: 'Terminal text', unit: 'px' },
  { name: 'rest', words: 'List and buttons', unit: '%' },
];

/** Lies over the page and moves nothing. Its own size and place stay as they are, or a button would slip away from under the mouse. */
@Component({
  selector: 'g-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst, FontRow, MakeTheme, Themes],
  template: `
    <section role="dialog" aria-label="Settings">
      @if (making(); as making) { <g-make-theme [making]="making" (done)="this.making.set(null)" /> } @else {
      <h2>Settings</h2>
      @if (sizes.now(); as now) {
        @for (row of rows; track row.name; let first = $first) {
          <div role="group" [attr.aria-label]="row.words">
            <span>{{ row.words }}</span>
            <button type="button" [attr.aria-label]="row.words + ': smaller'" [attr.aria-disabled]="now[row.name] <= dials[row.name].least" (click)="sizes.turn(row.name, 'down')">−</button>
            <output>{{ now[row.name] }} {{ row.unit }}</output>
            <button type="button" [gFocusFirst]="first" [attr.aria-label]="row.words + ': larger'" [attr.aria-disabled]="now[row.name] >= dials[row.name].most" (click)="sizes.turn(row.name, 'up')">+</button>
          </div>
          @if (first) { <g-font-row /> }
        }
      }
      <g-themes (make)="making.set($event)" />
      }
      <footer>
        @if (desk.letter(); as letter) { <p>Gripterm {{ letter.version.number }} · {{ letter.version.commit }}</p> }
        <button type="button" class="quiet" (click)="done.emit()">Close <kbd>Esc</kbd></button>
      </footer>
    </section>
  `,
  styles: `
    section { display: grid; gap: 10px; width: 430px; max-width: calc(100vw - 24px); max-height: calc(100vh - 60px); padding: 14px 16px 12px; overflow: hidden auto; scrollbar-width: thin; scrollbar-color: var(--pick) transparent; border: 1px solid var(--bar); border-radius: 8px; background: var(--side); box-shadow: 0 8px 24px var(--shade); }
    h2 { margin: 0; font: 600 15px/1.3 var(--text); }
    div { display: grid; grid-template-columns: 1fr 34px 64px 34px; align-items: center; }
    div button { padding: 0; font-size: 16px; }
    [aria-disabled=true] { background: none; color: var(--dim); cursor: default; }
    output { text-align: center; font-variant-numeric: tabular-nums; }
    footer { display: flex; justify-content: flex-end; align-items: center; }
    p { flex: 1; margin: 0; color: var(--dim); font-size: 12px; user-select: text; }
    .quiet { margin-right: -8px; }
  `,
})
export class SettingsPanel {
  public readonly done = output();

  protected readonly desk = inject(Desk);
  protected readonly sizes = inject(Sizes);
  /** The person makes a theme of their own, and has nothing else in front of them. */
  protected readonly making = signal<Making | null>(null);
  protected readonly rows = ROWS;
  protected readonly dials = DIALS;

  constructor() {
    givesTheKeyboardBack();
  }
}
