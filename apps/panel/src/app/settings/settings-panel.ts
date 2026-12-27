import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, inject, output } from '@angular/core';
import { DIALS, type Settings } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { FocusFirst } from '../look/focus-first';
import { Sizes } from './sizes';

interface Row {
  readonly name: keyof Settings;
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
  imports: [FocusFirst],
  template: `
    <section role="dialog" aria-labelledby="settings">
      <h2 id="settings">Settings</h2>
      @if (sizes.now(); as now) {
        @for (row of rows; track row.name; let first = $first) {
          <div role="group" [attr.aria-label]="row.words">
            <span>{{ row.words }}</span>
            <button type="button" [attr.aria-label]="row.words + ': smaller'" [attr.aria-disabled]="now[row.name] <= dials[row.name].least" (click)="sizes.turn(row.name, 'down')">−</button>
            <output>{{ now[row.name] }} {{ row.unit }}</output>
            <button type="button" [gFocusFirst]="first" [attr.aria-label]="row.words + ': larger'" [attr.aria-disabled]="now[row.name] >= dials[row.name].most" (click)="sizes.turn(row.name, 'up')">+</button>
          </div>
        }
      }
      <footer>
        @if (desk.letter(); as letter) { <p>Gripterm {{ letter.version.number }} · {{ letter.version.commit }}</p> }
        <button type="button" class="quiet" (click)="done.emit()">Close <kbd>Esc</kbd></button>
      </footer>
    </section>
  `,
  styles: `
    section { display: grid; gap: 10px; min-width: 320px; padding: 14px 16px 12px; border: 1px solid var(--bar); border-radius: 8px; background: var(--side); box-shadow: 0 8px 24px #0009; }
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
  protected readonly rows = ROWS;
  protected readonly dials = DIALS;

  constructor() {
    const document = inject(DOCUMENT);
    const before = document.activeElement;
    // Back to where the person was, unless they have gone somewhere else by themselves.
    inject(DestroyRef).onDestroy(() => { if (document.activeElement === document.body && before instanceof HTMLElement) before.focus(); });
  }
}
