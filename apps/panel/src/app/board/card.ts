import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input, output } from '@angular/core';
import { type Address, inTheMiddle, needsThePerson } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { AgentMark } from '../look/agent-mark';
import { FocusFirst } from '../look/focus-first';
import { StateOf } from '../look/state-of';
import { isFirst } from '../terminals/presses';
import { howLong, wordsFor } from '../terminals/words';
import { Board } from './board';
import { CardMenu } from './card-menu';
import { type Card, nameOf } from './cards';
import { Carry } from './carry';
import { Moves } from './moves';

/** These have a meaning of their own, and a press on them leads into no terminal. */
const OWN_MEANING = 'button:not(.title), form, input, [role=alertdialog]';
const hasOwnMeaning = (target: EventTarget | null): boolean => target instanceof Element && target.closest(OWN_MEANING) !== null;

/** One terminal, or what is left of a closed one: what it is, what it does and what it asks. A press leads into it, and it is carried to where it belongs. */
@Component({
  selector: 'g-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AgentMark, FocusFirst, StateOf],
  template: `
    <button type="button" class="title" [title]="hint()" [attr.aria-label]="label()">
      @if (card().place !== null) { <span class="no">{{ card().place }}</span> }
      <b>{{ name() }}</b>
      <g-agent-mark [agent]="agent()" />
    </button>
    <div class="line">
      @if (card().terminal; as terminal) { <g-state-of [terminal]="terminal" [isAskedBelow]="words() !== null" /> } @else { <span class="over"><i aria-hidden="true"></i>closed <time>{{ closedFor() }}</time></span> }
      @if (card().isGone) { <span class="chip gone" title="The file of its workflow does not have that stage any more. When it is there again the card goes back to it">its stage is gone</span> }
      @if (note(); as own) { <span class="chip">{{ own }}</span> }
      <button type="button" class="move" aria-haspopup="menu" [attr.aria-label]="'Move ' + name()" (click)="isFirst($event) && ask($event)">{{ card().at === null && board.lanes().length > 0 ? 'Put on a stage' : 'Move' }}</button>
    </div>
    @if (words(); as asked) { <p class="words">{{ asked }}</p> }
    @if (card().under.length > 0) {
      <div class="under">
        @for (one of card().under; track one.address.number) {
          <button type="button" [title]="one.name + ' (t' + one.address.number + '). Press it to go into its terminal'" (click)="isFirst($event) && enters.emit(one.address)"><g-agent-mark [agent]="one.agent" /><b>{{ one.name }}</b><g-state-of [terminal]="one" [isAskedBelow]="true" /></button>
        }
      </div>
    }
    @if (moves.asking() === card().number && card().terminal; as terminal) {
      <section role="alertdialog" [attr.aria-label]="'Close ' + terminal.name + '?'">
        <p>{{ inTheMiddle(terminal.state) ? 'It is in the middle of something: ' + wordsFor(terminal.state) + '. What it does now is lost.' : 'It is not busy any more, so nothing is lost.' }}</p>
        <button type="button" class="main" gFocusFirst (click)="isFirst($event) && moves.end(card(), terminal)">Close it</button>
        <button type="button" class="quiet" (click)="keep()">Keep it</button>
      </section>
    }
  `,
  styles: `
    :host { position: relative; display: grid; gap: 2px; padding: 6px 9px 5px; border: 1px solid #2f4350; border-radius: 8px; background: var(--base); cursor: pointer; scroll-margin: 44px 0 14px; }
    :host(:hover) { border-color: #5a7585; }
    :host(.calls) { border-color: #b65b50; }
    :host(.on) { border-color: var(--ink); box-shadow: 0 0 0 1px var(--ink); }
    :host(:has(.title:focus-visible)) { outline: 2px solid var(--work); outline-offset: 2px; }
    :host(.lifted:not(.ghost)) { opacity: .35; }
    /* The terminal is gone, and what is left of it is paler. */
    :host(.closed) { background: none; }
    :host(.closed) .title b { color: var(--idle); }
    :host(.closed) g-agent-mark { opacity: .6; }
    .title { display: flex; align-items: flex-start; gap: 6px; min-width: 0; min-height: 0; padding: 0; border: 0; background: none; font: 600 14px/1.35 var(--text); text-align: left; cursor: inherit; outline: 0; }
    /* It leads somewhere, as a link does. */
    :host(:hover) .title b { text-decoration: underline 1px; text-underline-offset: 3px; }
    .title b { flex: 1; display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
    .no { color: var(--dim); font: 400 12px/19px var(--text); }
    .line { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 7px; min-width: 0; min-height: 22px; }
    .over { display: flex; align-items: center; gap: 6px; color: var(--dim); font-size: 13px; }
    .over i { width: 10px; height: 0; border-top: 2px solid var(--dim); }
    .over time { font-size: 12px; }
    .chip { max-width: 100%; padding: 1px 6px; overflow: hidden; border-radius: 4px; background: #ffffff1c; font-size: 12px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
    .gone { border: 1px dashed var(--dim); background: none; }
    .move { min-height: 22px; margin: 0 -5px 0 auto; padding: 0 7px; background: none; color: var(--dim); font-size: 12px; }
    :host(:is(:hover, :focus-within, .on)) .move { background: var(--field); color: var(--ink); }
    .words { display: -webkit-box; margin: 0; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; color: var(--dim); font-size: 12.5px; line-height: 1.35; overflow-wrap: anywhere; }
    /* Those that stand below it in the list: a line each. */
    .under { display: grid; margin: 3px -5px 0; padding-top: 3px; border-top: 1px solid #2a3c47; }
    .under button { display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 24px; padding: 2px 5px; background: none; font-weight: 400; text-align: left; }
    .under button:hover { background: var(--field); }
    .under b { flex: 1; overflow: hidden; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
    section { display: flex; flex-wrap: wrap; gap: 6px; margin: 3px -4px; padding: 8px; border: 1px solid var(--bar); border-radius: 6px; background: var(--side); cursor: default; }
    section p { flex: 1 0 100%; margin: 0; color: var(--idle); font-size: 12.5px; }
    section button { min-height: 26px; }
  `,
  host: {
    '[attr.data-card]': 'card().number', '[class.on]': 'isChosen()', '[class.closed]': 'card().terminal === null', '[class.calls]': 'calls()', '[class.lifted]': 'isLifted()',
    '(pointerdown)': 'begins($event)', '(click)': 'press($event)', '(contextmenu)': 'ask($event)', '(focusin)': 'board.chosen.set(card().number)', '(keydown.escape)': 'keep()',
  },
})
export class CardView {
  public readonly card = input.required<Card>();
  public readonly enters = output<Address>();

  protected readonly board = inject(Board);
  protected readonly moves = inject(Moves);
  protected readonly isFirst = isFirst;
  protected readonly inTheMiddle = inTheMiddle;
  protected readonly wordsFor = wordsFor;
  protected readonly name = computed(() => nameOf(this.card()));
  protected readonly agent = computed(() => this.card().terminal?.agent ?? this.card().closed?.agent ?? '');
  protected readonly note = computed(() => { const { terminal, closed } = this.card(); return terminal === null ? closed?.note ?? null : terminal.note; });
  protected readonly words = computed(() => { const { address, terminal } = this.card(); return terminal === null ? null : this._desk.words().get(`${address.machine}/${address.number}`) ?? null; });
  protected readonly closedFor = computed(() => howLong((this.card().closed?.forMs ?? 0) + this.board.passed()));
  /** Somebody carries it, and this is where it was. */
  protected readonly isLifted = computed(() => this._carry.ghost()?.card.number === this.card().number);
  protected readonly isChosen = computed(() => this.board.chosen() === this.card().number);
  /** It needs the person, or one of those below it does. */
  protected readonly calls = computed(() => { const { terminal, under } = this.card(); return [...(terminal === null ? [] : [terminal]), ...under].some((one) => needsThePerson(one)); });
  protected readonly hint = computed(() => (this.card().terminal === null ? 'Its terminal is closed. Carry it to another stage' : 'Press it to go into its terminal. Carry it to another stage'));
  protected readonly label = computed(() => {
    const { terminal, at } = this.card();
    const lane = this.board.lanes().find(({ id }) => id === at?.workflow);
    const stage = lane?.workflow?.stages.find(({ id }) => id === at?.stage);
    return `${this.name()}, ${terminal === null ? 'closed' : wordsFor(terminal.state)}, ${stage === undefined ? 'in no workflow' : `at ${stage.name}`}`;
  });

  private readonly _desk = inject(Desk);
  private readonly _menu = inject(CardMenu);
  private readonly _carry = inject(Carry);
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** The press has begun here. Whoever marks a text in a field and lets go beside it has pressed none. */
  private _hasBegun = false;

  constructor() {
    afterRenderEffect(() => {
      if (this.board.wantsKeys() !== this.card().number) return;
      this._host.querySelector<HTMLElement>('.title')?.focus({ preventScroll: true });
      this._host.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      this.board.wantsKeys.set(null);
    });
  }

  /** By its button, or by the other button of the mouse. */
  protected ask(event: Event): void {
    event.preventDefault();
    this._menu.ask(this.card(), this._host.querySelector('.move') ?? this._host);
  }

  /** A press, or the beginning of a way. */
  protected begins(event: PointerEvent): void {
    this._hasBegun = !hasOwnMeaning(event.target);
    const place = this._host.closest<HTMLElement>('.rolls');
    if (this._hasBegun && place !== null) this._carry.begin(event, this.card(), this._host, place);
  }

  protected press(event: MouseEvent): void {
    // A key on its name makes a click that no mouse has made.
    const isMeant = (event.detail === 0 || this._hasBegun) && !hasOwnMeaning(event.target) && isFirst(event);
    this._hasBegun = false;
    if (isMeant && this.card().terminal !== null) this.enters.emit(this.card().address);
  }

  protected keep(): void {
    if (this.moves.asking() !== this.card().number) return;
    this.moves.asking.set(null);
    this.board.wantsKeys.set(this.card().number);
  }
}
