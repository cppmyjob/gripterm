import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FocusFirst } from '../look/focus-first';
import { isFirst } from '../terminals/presses';
import { type Waiting, wantsAWord, whyItWaits } from '../terminals/waits';
import { Board } from './board';
import type { Card } from './cards';
import { Offers } from './offers';

/** As the core has it. */
const MOST_SIGNS = 500;

/** Words for the agent of the card: the stage where it has come offers them, or the person has sent them and they wait, or have been taken back. They go only when somebody presses. */
@Component({
  selector: 'g-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <form (submit)="$event.preventDefault(); submits()" (keydown.escape)="giveBack()">
      <label [attr.for]="'tell-' + card().number">{{ label() }}</label>
      <input #field [gFocusFirst]="offers.isHeld(card())" [id]="'tell-' + card().number" autocomplete="off" spellcheck="false" [maxLength]="most" [readOnly]="waiting() !== null" [value]="words()" (input)="offers.write(card(), field.value)">
      @if (waiting(); as waiting) {
        @if (wantsAWord(waiting)) { <button type="submit" class="main" [disabled]="offers.isUnderWay(card())">Send now</button> }
        <button type="button" class="quiet" [disabled]="offers.isUnderWay(card())" (click)="isFirst($event) && takeBack(waiting, field)">Take it back</button>
      } @else {
        <button type="submit" class="main" [disabled]="!canSend()">{{ offers.isUnderWay(card()) ? 'Sending…' : 'Send' }}</button><button type="button" class="quiet" (click)="isFirst($event) && drop()">Not now</button>
      }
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
  protected readonly wantsAWord = wantsAWord;
  protected readonly most = MOST_SIGNS;
  /** What its agent is still to hear from the person; null when nothing of that waits. */
  protected readonly waiting = computed(() => this.card().terminal?.toSend ?? null);
  protected readonly label = computed(() => (this.waiting() !== null ? 'Your words for its agent' : this.offers.isNotYet(this.card()) ? 'What is still to be done?' : 'Tell the agent?'));
  protected readonly words = computed(() => this.offers.wordsFor(this.card()) ?? '');
  protected readonly canSend = computed(() => this.words().trim() !== '' && !this.offers.isUnderWay(this.card()));
  protected readonly says = computed(() => { const waiting = this.waiting(); return this.offers.whyStill(this.card()) ?? (waiting === null ? null : whyItWaits(waiting)); });

  private readonly _board = inject(Board);

  /** With Enter in the field too. What waits goes only when it has to be said. */
  protected submits(): void {
    const waiting = this.waiting();
    const can = waiting === null ? this.canSend() : wantsAWord(waiting) && !this.offers.isUnderWay(this.card());
    if (!can) return;
    void (waiting === null ? this.offers.send(this.card()) : this.offers.sendNow(this.card()));
    this.giveBack();
  }

  /** The person goes on with the words. Those about a file go back there. */
  protected takeBack(waiting: Waiting, field: HTMLInputElement): void {
    void this.offers.takeBack(this.card(), waiting);
    if (waiting.remarks === undefined) field.focus();
    else this.giveBack();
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
