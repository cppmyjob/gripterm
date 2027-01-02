import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { needsThePerson, reasonShown } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { FINISHED, inOneRow, inWords } from '../terminals/words';

/** What a terminal does and for how long, with the sign it has in the list. The board says it in the same words. */
@Component({
  selector: 'g-state-of',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<i aria-hidden="true"></i>@if (!isShort()) { <span>{{ inOneRow(says().word) }}</span><time>{{ says().time }}</time> }',
  styles: `
    :host { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--idle); font-size: 13px; white-space: nowrap; }
    span { overflow: hidden; text-overflow: ellipsis; }
    time { flex: none; color: var(--dim); font-size: 12px; font-weight: 400; font-variant-numeric: tabular-nums; }
    i { flex: none; box-sizing: border-box; width: 10px; height: 10px; border: 2px solid var(--idle); border-radius: 50%; }
    :host(:is([data-state=working], [data-state=starting], [data-state=background])) { color: var(--work); }
    :host(:is([data-state=working], [data-state=background])) i { border-color: var(--work); }
    :host([data-state=working]) i { background: linear-gradient(90deg, var(--work) 50%, transparent 50%); }
    :host([data-state=starting]) i { border: 2px dotted var(--work); }
    :host([data-state=unclear]) i { border-style: dotted; }
    :host([data-state=stopped]) i { height: 2px; border-width: 1px; border-radius: 0; }
    :host(.finished) i { width: auto; height: auto; border: 0; font: 700 12px/10px var(--text); }
    :host(.finished) i::before { content: "\\2713"; }
    :host(.marked) { color: var(--ink); font-weight: 600; }
    :host(.marked) i { border: 2px solid var(--ink); background: var(--ink); }
    /* As many as are counted above the list. */
    :host(.calls) { color: var(--calls); font-weight: 600; }
    :host(.calls) i { border: 2px solid var(--calls); background: var(--calls); }
  `,
  host: { '[attr.data-state]': 'terminal().turn === null ? terminal().state.kind : "idle"', '[class.marked]': 'isMarked()', '[class.calls]': 'calls()', '[class.finished]': 'says().word === FINISHED', '[attr.title]': 'isShort() ? says().word : null' },
})
export class StateOf {
  public readonly terminal = input.required<TerminalView>();
  /** What it asks stands below, so it is not said twice. */
  public readonly isAskedBelow = input(false);
  /** Only the sign, where there is hardly any room. What it means the mouse tells. */
  public readonly isShort = input(false);

  protected readonly FINISHED = FINISHED;
  protected readonly inOneRow = inOneRow;
  protected readonly says = computed(() => inWords(this.terminal(), this._desk.clock(), this.isAskedBelow()));
  protected readonly isMarked = computed(() => reasonShown(this.terminal()) !== null);
  protected readonly calls = computed(() => needsThePerson(this.terminal()));

  private readonly _desk = inject(Desk);
}
