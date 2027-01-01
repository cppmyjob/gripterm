import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output } from '@angular/core';
import { type Address, keyOf, needsThePerson } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { AgentMark } from '../look/agent-mark';
import { StateOf } from '../look/state-of';
import { isFirst } from '../terminals/presses';
import { Board } from './board';

/** One that stands below another terminal: a line in the card of that, or at the stage where it works itself. A press leads into its terminal. */
@Component({
  selector: 'g-part',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AgentMark, StateOf],
  template: `
    <button type="button" [title]="terminal().name + ' (t' + terminal().address.number + ')' + (of() === null ? '' : ', for ' + of()) + '. Press it to go into its terminal'" (click)="isFirst($event) && enters.emit(terminal().address)">
      <span class="line"><span class="named">@if (of() !== null) { <span class="from" aria-hidden="true">↳</span> }<g-agent-mark [agent]="terminal().agent" /><b>{{ terminal().name }}</b></span><g-state-of [terminal]="terminal()" [isAskedBelow]="words() !== null" [isShort]="isShort()" /></span>
      @if (of(); as whose) { <span class="whose">{{ whose }}</span> }
      @if (words(); as asked) { <span class="words">{{ asked }}</span> }
    </button>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    button { display: block; width: 100%; min-height: 24px; padding: 2px 5px; border-radius: 5px; background: none; font-weight: 400; text-align: left; }
    button:hover { background: var(--field); }
    /* A long name has the row for itself, and what it does stands below: two of them are told apart by nothing else. */
    .line { display: flex; flex-wrap: wrap; align-items: center; column-gap: 6px; }
    .named { display: flex; flex: 1 1 auto; align-items: center; gap: 6px; min-width: 0; max-width: 100%; }
    b { flex: 1; min-width: 0; overflow: hidden; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
    .whose, .words { display: block; overflow: hidden; color: var(--dim); font-size: 12px; line-height: 1.35; text-overflow: ellipsis; }
    .whose { padding-left: 19px; white-space: nowrap; }
    .words { display: -webkit-box; padding: 1px 0 2px 19px; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
    .from { color: var(--dim); }
    /* Alone at a stage it is no card: that stands somewhere else. */
    :host(.alone) button { padding: 4px 8px; border: 1px dashed #4b6473; border-radius: 8px; }
    :host(.alone) g-state-of { margin-left: 19px; }
    :host(.alone.calls) button { border-color: #b65b50; }
    :host(.kin) button { border-color: var(--ink); background: var(--field); }
  `,
  host: { '[class.alone]': 'of() !== null', '[class.calls]': 'of() !== null && calls()', '[class.kin]': 'of() !== null && board.kin() === main()', '(pointerenter)': 'of() !== null && board.kin.set(main())', '(pointerleave)': 'of() !== null && board.kin.set(null)' },
})
export class PartLine {
  public readonly terminal = input.required<TerminalView>();
  /** The number of the card it belongs to. */
  public readonly main = input.required<number>();
  /** What that one is called, when its line stands somewhere else; null in the card itself. */
  public readonly of = input<string | null>(null);
  /** There is hardly any room. */
  public readonly isShort = input(false);
  public readonly enters = output<Address>();

  protected readonly board = inject(Board);
  protected readonly isFirst = isFirst;
  protected readonly calls = computed(() => needsThePerson(this.terminal()));
  /** Only what it asks. */
  protected readonly words = computed(() => (this.calls() ? this._desk.words().get(keyOf(this.terminal().address)) ?? null : null));

  private readonly _desk = inject(Desk);

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.board.leaves(this.main()); });
  }
}
