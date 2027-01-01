import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { TerminalState } from '@gripterm/core';
import { FocusFirst } from '../look/focus-first';
import { isFirst } from '../terminals/presses';
import { Board } from './board';
import type { Card } from './cards';
import { Offers } from './offers';

/** As the core has it. */
const MOST_SIGNS = 500;
/** What an agent is doing that hears nothing now. */
const FIRST: Readonly<Partial<Record<TerminalState['kind'], string>>> = {
  working: 'Its turn goes on. Send this when it is over.',
  waiting: 'It asks something first.',
  starting: 'It is only starting.',
  unclear: 'Nobody can say what it does now. Have a look at its terminal.',
  stopped: 'Nothing runs there. Start it again first.',
};

/** The card has come to a stage that has words for the agent. They are offered here, and go only when somebody presses. */
@Component({
  selector: 'g-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <form (submit)="$event.preventDefault(); canSend() && send()" (keydown.escape)="giveBack()">
      <label [attr.for]="'tell-' + card().number">{{ offers.isHeld(card()) ? 'What is still to be done?' : 'Tell the agent?' }}</label>
      <input #field [gFocusFirst]="offers.isHeld(card())" [id]="'tell-' + card().number" autocomplete="off" spellcheck="false" [maxLength]="most" [value]="words()" (input)="offers.write(card(), field.value)">
      <button type="submit" class="main" [disabled]="!canSend()">{{ offers.isUnderWay(card()) ? 'Sending…' : 'Send' }}</button><button type="button" class="quiet" (click)="isFirst($event) && drop()">Not now</button>
      @if (says(); as words) { <p role="status">{{ words }}</p> }
    </form>
  `,
  styles: `
    form { display: flex; flex-wrap: wrap; gap: 6px; margin: 3px -4px; padding: 8px; border: 1px solid var(--bar); border-radius: 6px; background: var(--side); cursor: default; }
    label { flex: 1 0 100%; color: var(--idle); font-size: 12.5px; }
    input { flex: 1 0 100%; min-width: 0; height: 28px !important; font: 13px var(--mono) !important; }
    button { min-height: 26px; }
    .main:disabled { background: var(--field); color: var(--dim); }
    p { flex: 1 0 100%; margin: 0; color: var(--idle); font-size: 12.5px; }
  `,
})
export class Offer {
  public readonly card = input.required<Card>();

  protected readonly offers = inject(Offers);
  protected readonly isFirst = isFirst;
  protected readonly most = MOST_SIGNS;
  protected readonly words = computed(() => this.offers.wordsFor(this.card()) ?? '');
  protected readonly canSend = computed(() => this._first() === null && this.words().trim() !== '' && !this.offers.isUnderWay(this.card()));
  protected readonly says = computed(() => this.offers.whyStill(this.card()) ?? this._first());

  private readonly _board = inject(Board);
  /** Why its agent hears nothing now; null when it does. */
  private readonly _first = computed(() => FIRST[this.card().terminal?.state.kind ?? 'stopped'] ?? null);

  protected send(): void {
    void this.offers.send(this.card());
    this.giveBack();
  }

  protected drop(): void {
    this.offers.drop(this.card());
    this.giveBack();
  }

  /** The person goes on with the card, or with its agent. */
  protected giveBack(): void {
    this._board.wantsKeys.set(this.card().number);
  }
}
