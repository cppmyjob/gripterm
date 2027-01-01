import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { isFirst } from '../terminals/presses';
import { howLong } from '../terminals/words';
import { Board } from './board';
import type { Card } from './cards';
import { OTHER } from './columns';
import { Moves } from './moves';

/** Whom a card waits for, and since when. A press on the cross says that it has come. */
@Component({
  selector: 'g-awaited',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (one of all(); track one.who) {
      <span class="chip" [title]="'Waits for ' + one.who">@if (holder() === null) { waits for }@if (isNamed()) { <b>{{ one.who }}</b> · }<time>{{ one.time }}</time><button type="button" [title]="'Press it when that has come: ' + one.who + '. Then it is with you again'" [attr.aria-label]="one.who + ' is not waited for any more'" (click)="isFirst($event) && moves.waitFor(card(), one.who, true)">×</button></span>
    }
  `,
  styles: `
    :host { display: contents; }
    .chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; min-height: 20px; padding: 0 6px; border-radius: 4px; background: var(--veil); font-size: 12px; white-space: nowrap; }
    b { overflow: hidden; font-weight: 600; text-overflow: ellipsis; }
    button { min-height: 18px; margin-right: -5px; padding: 0 5px; background: none; color: var(--dim); font-size: 13px; }
    button:hover { color: var(--ink); }
  `,
})
export class Awaited {
  public readonly card = input.required<Card>();

  protected readonly moves = inject(Moves);
  protected readonly isFirst = isFirst;
  /** Null in the own column, and in no workflow. */
  protected readonly holder = computed(() => (this.card().at === null ? null : this._board.columnOf(this.card())));
  /** The column says it already, as long as it is one of its people and the only one. */
  protected readonly isNamed = computed(() => this.holder() === null || this.holder() === OTHER || this.card().awaits.length > 1);
  protected readonly all = computed(() => this.card().awaits.map(({ who, forMs }) => ({ who, time: howLong(forMs + this._board.passed()) })));

  private readonly _board = inject(Board);
}
