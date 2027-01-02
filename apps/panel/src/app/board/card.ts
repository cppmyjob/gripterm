import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, input, output } from '@angular/core';
import { type Address, inTheMiddle } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { AgentMark } from '../look/agent-mark';
import { FocusFirst } from '../look/focus-first';
import { StateOf } from '../look/state-of';
import { isFirst } from '../terminals/presses';
import { howLong, namesOf, toHear, wordsFor } from '../terminals/words';
import { Awaited } from './awaited';
import { Board } from './board';
import { CardMenu } from './card-menu';
import { type Card, callsOf, isForLater, isOnlyClosed, nameOf } from './cards';
import { Carry } from './carry';
import { Moves } from './moves';
import { Naming } from './naming';
import { Offer } from './offer';
import { Offers } from './offers';
import { PartLine } from './part';
import { Sights } from './sights';
import { Tasks } from './tasks';
import { Trails } from './trails';
import { WishOf } from './wish';

/** These have a meaning of their own, and a press on them leads into no terminal. */
const OWN_MEANING = 'button:not(.title), form, input, [role=alertdialog]';
const hasOwnMeaning = (target: EventTarget | null): boolean => target instanceof Element && target.closest(OWN_MEANING) !== null;

/** One terminal, or what is left of a closed one: what it is, what it does and what it asks. A press leads into it, and it is carried to where it belongs. */
@Component({
  selector: 'g-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AgentMark, Awaited, FocusFirst, Naming, Offer, PartLine, StateOf, WishOf],
  template: `
    <button type="button" class="title" [title]="hint()" [attr.aria-label]="label()">
      @if (card().place !== null) { <span class="no">{{ card().place }}</span> }
      <b>{{ name() }}</b>
      @if (!isAway()) { <g-agent-mark [agent]="agent()" /> }
    </button>
    @if (!isQuiet()) {
      <div class="line">
        @if (card().terminal; as terminal) { <g-state-of [terminal]="terminal" [isAskedBelow]="words() !== null" /> } @else if (isForLater()) { <span class="over">for later</span> } @else { <span class="over"><i aria-hidden="true"></i>closed <time>{{ closedFor() }}</time></span> }
        @if (card().isGone) { <span class="chip gone" title="The file of its workflow does not have that stage any more. When it is there again the card goes back to it">its stage is gone</span> }
        @if (note(); as own) { <span class="chip">{{ own }}</span> }
        @if (trails.comesAgain(card()); as again) { <span class="chip again" title="So often it has come to this stage. Maybe the work goes round in circles">{{ again }}</span> }
        @if (!isAway()) {
          @if (!isUnnamed()) { <g-awaited [card]="card()" /> }
          @if (isForLater()) { <button type="button" class="on-again" title="A terminal begins with what is written here" (click)="isFirst($event) && moves.goOn(card(), false)">Start</button> } @else if (card().closed?.isLost === false) { <button type="button" class="on-again" title="Its conversation goes on in a new terminal" (click)="isFirst($event) && moves.goOn(card(), false)">Go on</button> }
          @if (isOnlyClosed(card()) && card().at !== null) { <button type="button" class="on-again" title="The card goes from the board into the list of what is done" (click)="isFirst($event) && moves.finish(card())">Done</button> }
          <button type="button" class="move" aria-haspopup="menu" [attr.aria-label]="'Move ' + name()" (click)="isFirst($event) && ask($event)">{{ card().at === null && board.lanes().length > 0 ? 'Put on a stage' : 'Move' }}</button>
        }
      </div>
    }
    @if ((isQuiet() ? note() : null) ?? words(); as asked) { <p class="words">{{ asked }}</p> }
    @if (card().under.length > 0) {
      <div class="under">
        @for (one of card().under; track one.address.number) { <g-part [terminal]="one" [main]="card().number" [isShort]="isAway()" (enters)="enters.emit($event)" /> }
      </div>
    }
    @if (isAway()) {
      <div class="line">
        @if (!isUnnamed()) { <g-awaited [card]="card()" /> }
        @if (card().terminal === null) { <span class="over">{{ isForLater() ? 'for later' : 'closed' }}</span> }
        <button type="button" class="move more" aria-haspopup="menu" [attr.aria-label]="'Move ' + name() + ', and more'" (click)="isFirst($event) && ask($event)">⋯</button>
      </div>
    }
    @if (card().wish !== undefined) { <g-wish [card]="card()" /> }
    @if (waitsToGo(); as words) { <p class="moved">{{ words }}</p> }
    @if (!isAway() && card().terminal?.knowsBoard === false) { <p class="aside" title="It asks what it can do only at its start. Close it and press Go on: its conversation goes on, and then it moves its card itself">Its agent hears of the board when it is started again</p> }
    @if (sights.isNew(card())) { <p class="moved">{{ card().moved === 'after-its-agents' ? 'went after its agents' : 'moved by its agent' }} <button type="button" title="It goes back to where it was before that" (click)="isFirst($event) && moves.putBack(card())">Put back</button></p> }
    @if (naming(); as asked) { <g-naming [asked]="asked" /> } @else if (offers.wordsFor(card()) !== null) { <g-offer [card]="card()" /> }
    @if (card().closed?.isLost) {
      <section role="group" aria-label="Its conversation is gone">
        <p>Its agent has thrown this conversation away.</p>
        <button type="button" class="main" title="A new conversation in the same folder. The card stays where it is" (click)="isFirst($event) && moves.goOn(card(), true)">Begin anew</button>
      </section>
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
    :host { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; padding: 6px 9px 5px; border: 1px solid var(--card); border-radius: 8px; background: var(--base); cursor: pointer; scroll-margin: 44px 0 14px; }
    :host(:hover) { border-color: var(--card-hot); }
    :host(.calls) { border-color: var(--call-edge); }
    :host(.kin) { border-color: var(--ink); }
    :host(.on) { border-color: var(--ink); box-shadow: 0 0 0 1px var(--ink); }
    :host(:has(.title:focus-visible)) { outline: 2px solid var(--work); outline-offset: 2px; }
    :host(.lifted:not(.ghost)) { opacity: .35; }
    /* The terminal is gone, and what is left of it is paler. */
    :host(.closed) { background: none; }
    :host(.closed) .title b { color: var(--idle); }
    :host(.closed) g-agent-mark { opacity: .6; }
    /* It has never had one. */
    :host(.later) { border-style: dashed; }
    /* Somebody else has the turn: it is small, and says more as soon as something happens in it. */
    :host(.away) { padding: 5px 8px 4px; }
    :host(.away:not(.calls)) .title b { color: var(--idle); font-weight: 500; }
    :host(.away:not(.calls)) .words { -webkit-line-clamp: 1; }
    .title { display: flex; align-items: flex-start; gap: 6px; min-width: 0; min-height: 0; padding: 0; border: 0; background: none; font: 600 14px/1.35 var(--text); text-align: left; cursor: inherit; outline: 0; }
    /* It leads somewhere, as a link does. */
    :host(:hover) .title b { text-decoration: underline 1px; text-underline-offset: 3px; }
    .title b { flex: 1; display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
    .no { color: var(--dim); font: 400 12px/19px var(--text); }
    .line { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 7px; min-width: 0; min-height: 22px; }
    .over { display: flex; align-items: center; gap: 6px; color: var(--dim); font-size: 13px; }
    .over i { width: 10px; height: 0; border-top: 2px solid var(--dim); }
    .over time { font-size: 12px; }
    .chip { max-width: 100%; padding: 1px 6px; overflow: hidden; border-radius: 4px; background: var(--veil); font-size: 12px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
    .gone { border: 1px dashed var(--dim); background: none; }
    .again { border: 1px solid var(--ink); background: none; font-weight: 600; }
    .on-again { min-height: 22px; margin-left: auto; padding: 0 7px; font-size: 12px; }
    .on-again + :is(.on-again, .move) { margin-left: 0; }
    .more { min-width: 26px; padding: 0 4px; font-size: 15px; line-height: 1; }
    .move { min-height: 22px; margin: 0 -5px 0 auto; padding: 0 7px; background: none; color: var(--dim); font-size: 12px; }
    :host(:is(:hover, :focus-within, .on)) .move { background: var(--field); color: var(--ink); }
    .words { display: -webkit-box; margin: 0; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; color: var(--dim); font-size: 12.5px; line-height: 1.35; overflow-wrap: anywhere; }
    /* Those that stand below it in the list: a line each. */
    .under { display: grid; margin: 3px -5px 0; padding-top: 3px; border-top: 1px solid var(--line-part); }
    .moved { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 8px; margin: 0; color: var(--work); font-size: 12px; }
    .moved button { min-height: 22px; padding: 0 8px; font-size: 12px; }
    .aside { margin: 0; color: var(--dim); font-size: 12px; line-height: 1.35; }
    section { display: flex; flex-wrap: wrap; gap: 6px; margin: 3px -4px; padding: 8px; border: 1px solid var(--bar); border-radius: 6px; background: var(--side); cursor: default; }
    section p { flex: 1 0 100%; margin: 0; color: var(--idle); font-size: 12.5px; }
    section button { min-height: 26px; }
  `,
  host: {
    '[attr.data-card]': 'card().number', '[class.on]': 'isChosen()', '[class.closed]': 'card().terminal === null', '[class.later]': 'isForLater()', '[class.away]': 'isAway()', '[class.calls]': 'calls()', '[class.lifted]': 'isLifted()', '[class.kin]': 'board.kin() === card().number && card().apart.length > 0',
    '(pointerenter)': 'board.points(this, card().number)', '(pointerleave)': 'board.leaves(this)',
    '(pointerdown)': 'begins($event)', '(click)': 'press($event)', '(contextmenu)': 'ask($event)', '(focusin)': 'board.chosen.set(card().number)', '(keydown.escape)': 'keep()',
  },
})
export class CardView {
  public readonly card = input.required<Card>();
  public readonly enters = output<Address>();

  protected readonly board = inject(Board);
  protected readonly moves = inject(Moves);
  protected readonly offers = inject(Offers);
  protected readonly sights = inject(Sights);
  protected readonly trails = inject(Trails);
  protected readonly isFirst = isFirst;
  protected readonly inTheMiddle = inTheMiddle;
  /** It stands in the column of somebody else. */
  protected readonly isAway = computed(() => this.card().at !== null && this.board.columnOf(this.card()) !== null);
  /** Nothing happens in it that somebody would have to know. */
  protected readonly isQuiet = computed(() => { const { terminal } = this.card(); return this.isAway() && terminal?.turn !== null; });
  /** The person is to write whom this one waits for. */
  protected readonly naming = computed(() => { const naming = this.moves.naming(); return naming?.card.number === this.card().number ? naming : null; });
  /** It stands there for that already. */
  protected readonly isUnnamed = computed(() => (this.naming()?.where ?? null) !== null);
  protected readonly wordsFor = wordsFor;
  protected readonly name = computed(() => nameOf(this.card()));
  protected readonly agent = computed(() => this.card().terminal?.agent ?? this.card().closed?.agent ?? '');
  protected readonly note = computed(() => { const { terminal, closed } = this.card(); return terminal === null ? closed?.note ?? null : terminal.note; });
  /** What its agent has asked or said, or what it is to hear first. */
  protected readonly words = computed(() => { const { address, terminal, closed } = this.card(); const begins = closed?.begins ?? ''; return terminal === null ? (begins === '' ? null : begins) : this._desk.words().get(`${address.machine}/${address.number}`) ?? null; });
  /** The person lets it go on, and its agent has not heard so yet. */
  protected readonly waitsToGo = computed(() => { const { terminal } = this.card(); return terminal?.mayGo === true ? toHear({ ...terminal, mail: [], owed: [] }, this.board.passed()) : null; });
  protected readonly closedFor = computed(() => howLong((this.card().closed?.forMs ?? 0) + this.board.passed()));
  /** Somebody carries it, and this is where it was. */
  protected readonly isLifted = computed(() => this._carry.ghost()?.card.number === this.card().number);
  protected readonly isChosen = computed(() => this.board.outlined()?.number === this.card().number);
  protected readonly calls = computed(() => callsOf(this.card()));
  protected readonly isForLater = computed(() => isForLater(this.card()));
  protected readonly isOnlyClosed = isOnlyClosed;
  protected readonly hint = computed(() => (this.isForLater() ? 'Nobody has begun with it yet. Press it to see and to change what is written for it' : this.card().terminal === null ? 'Its terminal is closed. Press it to go on with the same conversation' : 'Press it to go into its terminal. Carry it to another stage, or to whoever has the turn'));
  protected readonly label = computed(() => {
    const { terminal, at, awaits } = this.card();
    const lane = this.board.lanes().find(({ id }) => id === at?.workflow);
    const stage = lane?.workflow?.stages.find(({ id }) => id === at?.stage);
    return `${this.name()}, ${awaits.length === 0 || this.isUnnamed() ? '' : `waits for ${namesOf(awaits)}, `}${terminal === null ? (this.isForLater() ? 'for later' : 'closed') : wordsFor(terminal.state)}, ${stage === undefined ? 'in no workflow' : `at ${stage.name}`}`;
  });

  private readonly _desk = inject(Desk);
  private readonly _menu = inject(CardMenu);
  private readonly _carry = inject(Carry);
  private readonly _tasks = inject(Tasks);
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.board.leaves(this); });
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
    const place = this._host.closest<HTMLElement>('.rolls');
    if (!hasOwnMeaning(event.target) && place !== null) this._carry.begin(event, this.card(), this._host, place);
  }

  protected press(event: MouseEvent): void {
    // A key on its name makes a click that no mouse has made.
    const isMeant = (event.detail === 0 || this._carry.wasPressed(this.card())) && !hasOwnMeaning(event.target) && isFirst(event);
    if (!isMeant) return;
    if (this.isForLater()) void this._tasks.open(this.card());
    else if (this.card().terminal === null) void this.moves.goOn(this.card(), false);
    else this.enters.emit(this.card().address);
  }

  protected keep(): void {
    if (this.moves.asking() !== this.card().number) return;
    this.moves.asking.set(null);
    this.board.wantsKeys.set(this.card().number);
  }
}
