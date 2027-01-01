import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { reasonShown } from '@gripterm/core';
import { isFirst } from '../terminals/presses';
import { Board } from './board';
import type { Card } from './cards';
import { Moves } from './moves';
import { Offers } from './offers';

/** Its agent is ready for the next stage, and nobody goes on from this one without the person. */
@Component({
  selector: 'g-wish',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (words(); as words) { <p>{{ words }}</p> }
    <button type="button" class="main" [title]="'Its agent goes on to \u201C' + next() + '\u201D, and is told so'" (click)="isFirst($event) && lets(true)">Allow</button><button type="button" class="quiet" title="It stays here. You can say what is still to be done" (click)="isFirst($event) && lets(false)">Not yet</button>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 2px 0 3px; }
    p { flex: 1 0 100%; margin: 0; color: var(--idle); font-size: 12.5px; }
    button { min-height: 26px; padding: 0 9px; font-size: 12.5px; }
  `,
})
export class WishOf {
  public readonly card = input.required<Card>();
  /** It is said above its terminal, where there is more room, and not in the card. */
  public readonly isAbove = input(false);

  protected readonly isFirst = isFirst;
  protected readonly next = computed(() => this._board.nextOf(this.card())?.name ?? '');
  /** What the state of the card says already is not said twice. */
  protected readonly words = computed(() => {
    const { wish, terminal } = this.card();
    if (wish?.isKnown === true) return `You have written to it since. Only \u201CAllow\u201D lets it go on to \u201C${this.next()}\u201D.`;
    if (this.isAbove()) return `Nobody goes on from \u201C${this._board.stageOf(this.card())?.name ?? ''}\u201D without you.`;
    return terminal !== null && reasonShown(terminal)?.kind === 'ready' ? '' : `ready for \u201C${this.next()}\u201D`;
  });

  private readonly _board = inject(Board);
  private readonly _moves = inject(Moves);
  private readonly _offers = inject(Offers);

  /** In its terminal the person writes what is missing where they write to it anyway. */
  protected async lets(allowed: boolean): Promise<void> {
    const card = this.card();
    const isDone = await this._moves.letOn(card, allowed);
    if (isDone && !allowed && !this.isAbove()) this._offers.hold(card);
    else this._board.wantsKeys.set(card.number);
  }
}
