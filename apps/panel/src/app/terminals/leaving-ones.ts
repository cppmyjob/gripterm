import { ChangeDetectionStrategy, Component, computed, inject, input, output, untracked } from '@angular/core';
import { type Address, keyOf } from '@gripterm/core';
import type { LeavingView } from '@gripterm/protocol';
import { Board } from '../board/board';
import { Moves } from '../board/moves';
import { Desk } from '../desk/desk';
import { Keys } from '../look/this-system';

/** More of them would lie over what somebody reads. */
const MOST = 3;

/** One that was closed a moment ago, or several with one press. The line below it runs as long as it can be brought back. */
@Component({
  selector: 'g-leaving-one',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Keys],
  template: `
    <span>@if (count() > 1) {{{ count() }} terminals are closed} @else {<strong>{{ one().name }}</strong> is closed@if (one().by; as by) { by <strong>{{ by }}</strong>}@if (hasCard()) {. Its card stays}}</span>
    @if (one().isOver !== true) { <button type="button" (mousedown)="$event.preventDefault()" (click)="back.emit()">Undo @if (isNext()) { <kbd>{{ 'Alt+Z' | keys }}</kbd> }</button> }
    <i aria-hidden="true" [style.animation-duration.ms]="lasts()"></i>
  `,
  styles: `
    :host { position: relative; display: flex; align-items: center; gap: 12px; overflow: hidden; padding: 6px 6px 6px 14px; border-radius: 8px; background: var(--field); box-shadow: 0 8px 22px var(--shade-light); }
    span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    button { flex: none; background: var(--pick); }
    i { position: absolute; bottom: 0; left: 0; width: 100%; height: 2px; background: var(--work); animation: runs-out linear forwards; }
    @keyframes runs-out { to { width: 0; } }
  `,
  host: { role: 'status' },
})
class LeavingOne {
  public readonly one = input.required<LeavingView>();
  /** So many were closed with one press. */
  public readonly count = input.required<number>();
  /** The key brings this one back. */
  public readonly isNext = input.required<boolean>();
  public readonly back = output();

  /** It was on the board, and what is left of it still is. */
  protected readonly hasCard = computed(() => this._board.find(this.one().address.number) !== null);
  /** Said once: the line would jump if it was told anew with every letter how much is left. */
  protected readonly lasts = computed(() => untracked(this.one).leftMs);

  private readonly _board = inject(Board);
}

/** Whoever has closed the wrong one brings it back here, for a few seconds. */
@Component({
  selector: 'g-leaving-ones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LeavingOne],
  template: `@for (press of shown(); track keyOf(press.one.address)) { <g-leaving-one [one]="press.one" [count]="press.count" [isNext]="press.one === next()" (back)="back.emit(press.one.address)" /> }`,
  styles: `:host { display: grid; gap: 6px; max-width: 420px; }`,
})
export class LeavingOnes {
  public readonly back = output<Address>();
  /** The person looks at the board. That tells of what they have closed themselves, and its key takes back what they have done there. */
  public readonly onBoard = input(false);

  protected readonly keyOf = keyOf;
  /** The last one is nearest to the button that has closed it. */
  protected readonly shown = computed(() => {
    const all = this._desk.leaving().filter((one) => !this.onBoard() || one.byItself === true).toReversed();
    const isWith = (one: LeavingView, other: LeavingView): boolean => one === other || (one.together !== undefined && one.together === other.together);
    return all.filter((one, place) => all.findIndex((other) => isWith(one, other)) === place).slice(0, MOST).map((one) => ({ one, count: all.filter((other) => isWith(one, other)).length }));
  });

  /** The key brings this one back, unless something has been done with a card since. */
  protected readonly next = computed(() => (this.onBoard() || this._moves.isLast() ? undefined : this.shown().find(({ one }) => one.isOver !== true)?.one));

  private readonly _desk = inject(Desk);
  private readonly _moves = inject(Moves);
}
