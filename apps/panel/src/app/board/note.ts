import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Keys } from '../look/this-system';
import { isFirst } from '../terminals/presses';
import { Board } from './board';
import { Moves } from './moves';

/** What the person has done a moment ago with a card or a workflow, and the way back; or why it was not done. */
@Component({
  selector: 'g-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Keys],
  template: `
    @if (moves.note(); as note) {
      <p class="note" role="status"><span>{{ note.words }}</span>@if (note.canUndo) { <button type="button" (mousedown)="$event.preventDefault()" (click)="isFirst($event) && moves.undo()">Undo @if (board.isWanted() || moves.isLast()) { <kbd>{{ 'Alt+Z' | keys }}</kbd> }</button> }</p>
    }
  `,
  styles: `
    :host { z-index: 1; pointer-events: none; }
    p { display: flex; align-items: center; gap: 12px; max-width: 460px; min-height: 42px; margin: 0; padding: 6px 6px 6px 14px; border-radius: 8px; background: var(--field); color: var(--ink); font-size: 14px; box-shadow: 0 8px 22px var(--shade); pointer-events: auto; }
    p:not(:has(button)) { padding-right: 14px; border-left: 3px solid var(--ink); }
    button { flex: none; background: var(--pick); }
  `,
})
export class Note {
  protected readonly board = inject(Board);
  protected readonly moves = inject(Moves);
  protected readonly isFirst = isFirst;
}
