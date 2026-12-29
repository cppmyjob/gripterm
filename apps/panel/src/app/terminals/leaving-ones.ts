import { ChangeDetectionStrategy, Component, computed, inject, input, output, untracked } from '@angular/core';
import { type Address, keyOf } from '@gripterm/core';
import type { LeavingView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';

/** More of them would lie over what somebody reads. */
const MOST = 3;

/** One that was closed a moment ago. The line below it runs as long as it can be brought back. */
@Component({
  selector: 'g-leaving-one',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span><strong>{{ one().name }}</strong> is closed</span>
    <button type="button" (mousedown)="$event.preventDefault()" (click)="back.emit()">Undo @if (isNext()) { <kbd>Alt+Z</kbd> }</button>
    <i aria-hidden="true" [style.animation-duration.ms]="lasts()"></i>
  `,
  styles: `
    :host { position: relative; display: flex; align-items: center; gap: 12px; overflow: hidden; padding: 6px 6px 6px 14px; border-radius: 8px; background: var(--field); box-shadow: 0 8px 22px #0008; }
    span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    button { flex: none; background: var(--pick); }
    i { position: absolute; bottom: 0; left: 0; width: 100%; height: 2px; background: var(--work); animation: runs-out linear forwards; }
    @keyframes runs-out { to { width: 0; } }
  `,
  host: { role: 'status' },
})
class LeavingOne {
  public readonly one = input.required<LeavingView>();
  /** The key brings this one back. */
  public readonly isNext = input.required<boolean>();
  public readonly back = output();

  /** Said once: the line would jump if it was told anew with every letter how much is left. */
  protected readonly lasts = computed(() => untracked(this.one).leftMs);
}

/** Whoever has closed the wrong one brings it back here, for a few seconds. */
@Component({
  selector: 'g-leaving-ones',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LeavingOne],
  template: `@for (one of shown(); track keyOf(one.address)) { <g-leaving-one [one]="one" [isNext]="$first" (back)="back.emit(one.address)" /> }`,
  styles: `:host { display: grid; gap: 6px; max-width: 420px; }`,
})
export class LeavingOnes {
  public readonly back = output<Address>();

  protected readonly keyOf = keyOf;
  /** The last one is nearest to the button that has closed it. */
  protected readonly shown = computed(() => this._desk.leaving().toReversed().slice(0, MOST));

  private readonly _desk = inject(Desk);
}
