import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, computed, effect, inject, signal, untracked } from '@angular/core';
import { isSameName, reasonShown } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { isFirst } from '../terminals/presses';
import { wantsAWord, whyItWaits } from '../terminals/waits';
import { howLong } from '../terminals/words';
import { Board } from './board';
import { CardMenu } from './card-menu';
import { type Card, nameOf } from './cards';
import { Menu } from './menu';
import { Moves } from './moves';
import { Naming } from './naming';
import { Offer } from './offer';
import { Offers } from './offers';
import { Trails } from './trails';
import { WishOf } from './wish';

const NAMES = new Intl.ListFormat('en');
const placeOf = ({ number, at }: Card): string => `${number} ${at?.workflow}/${at?.stage}`;

/**
 * The stages of the work above its terminal: where it stands, and whom the person waits for. A
 * press moves it there. It is there for every terminal as soon as there is one workflow, so none
 * of them gets another size when somebody goes from one to the next. What has more to say opens
 * over the terminal, and that keeps its size too.
 */
@Component({
  selector: 'g-stages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Naming, Offer, WishOf],
  template: `
    @if (card(); as card) {
      <nav [attr.aria-label]="flow() === null ? 'Stages' : 'Stages of ' + flow()?.name" (mousedown)="$event.preventDefault()">
        @if (flow(); as flow) {
          <span class="flow" [title]="flow.name">{{ flow.name }}</span>
          <ol>
            @for (stage of flow.stages; track stage.id; let place = $index) {
              <li [class.far]="place < now() - 1 || place > now() + 1"><button type="button" [class.optional]="stage.optional" [class.been]="spent(card, stage.id) !== ''" [attr.aria-current]="place === now() ? 'step' : null" [title]="spent(card, stage.id) + hintFor(stage.name, place === now())" (click)="isFirst($event) && go(card, stage.id, $event)">{{ stage.name }}</button></li>
            }
          </ol>
        } @else {
          <span class="flow">{{ card.isGone ? 'Its stage is gone' : 'In no workflow' }}</span>
          <button type="button" aria-haspopup="menu" [disabled]="isBelow()" [title]="isBelow() ? 'This one works for \u201C' + nameOf(card) + '\u201D, and that is in no workflow' : 'To one of the workflows on the board'" (click)="isFirst($event) && ask(card, $event)">Put on a stage</button>
        }
        @if (next(); as stage) { <button type="button" class="tell" [class.calls]="isReady()" [attr.aria-expanded]="unfolds() === 'wish'" title="Its agent asks to go on. Press it to say whether it may" (click)="isFirst($event) && turn(card, 'wish')">ready for {{ stage.name }}</button> }
        @if (isOffered()) { <button type="button" class="tell" [attr.aria-expanded]="unfolds() === 'offer'" [title]="tells().why" (click)="isFirst($event) && turn(card, 'offer')">{{ tells().words }}</button> }
        <div role="group" aria-label="Whom it waits for">
          <span>Waits for</span>
          <p [class.full]="unseen().length > 0">@for (one of awaited(); track one.who) { <button type="button" class="person" [class.unseen]="unseen().includes(one.who)" [attr.data-who]="one.who" [attr.aria-pressed]="one.time !== null" [title]="one.time === null ? 'Press it when the next turn is that of ' + one.who : 'Press it when that has come. Then it is with you again'" (click)="isFirst($event) && moves.waitFor(card, one.who, one.time !== null)">{{ one.who }}@if (one.time !== null) { <time>{{ one.time }}</time> }</button> }</p>
          @if (unseen().length > 0) { <button type="button" class="more" aria-haspopup="menu" [title]="names.format(unseen()) + ', or something else'" [attr.aria-label]="'Waits for ' + names.format(unseen()) + ', or something else'" (click)="isFirst($event) && ask(card, $event)">+{{ unseen().length }}</button> }
          @else { <button type="button" class="more" title="Somebody or something else: a release, another ticket" aria-label="Waits for somebody or something else" (click)="isFirst($event) && moves.askWhat(card)">{{ awaited().length === 0 ? 'somebody…' : '…' }}</button> }
        </div>
      </nav>
      @if (naming(); as asked) { <section><g-naming [asked]="asked" /></section> } @else if (isUnfolded()) { <section>@if (unfolds() === 'wish') { <g-wish [card]="card" [isAbove]="true" /> } @else { <g-offer [card]="card" /> }</section> }
    }
  `,
  styleUrl: './stages.css',
  host: { '[class.open]': 'isUnfolded()', '(keydown.escape)': 'unfolds.set(null)' },
})
export class Stages {
  protected readonly moves = inject(Moves);
  protected readonly isFirst = isFirst;
  protected readonly nameOf = nameOf;
  protected readonly names = NAMES;
  /** The card of the terminal in front. For one that stands below another it is the card of that one: they are one piece of work. */
  protected readonly card = computed(() => this._board.find(this._desk.group()[0]?.address.number ?? null));
  protected readonly isBelow = computed(() => this._desk.group()[0] !== this._desk.chosen());
  protected readonly flow = computed(() => this._board.lanes().find(({ id }) => id === this.card()?.at?.workflow)?.workflow ?? null);
  /** At which of the stages it is. One that stands below another may work at a stage of its own; as long as nobody has said so it is where that one is. */
  protected readonly now = computed(() => { const stage = this._own() ?? this.card()?.at?.stage; return this.flow()?.stages.findIndex(({ id }) => id === stage) ?? -1; });
  /** Those who take part, and whoever else is waited for. Null is nobody waits for them. */
  protected readonly awaited = computed(() => {
    const [awaits, people] = [this.card()?.awaits ?? [], this.flow()?.people ?? []];
    const others = awaits.map(({ who }) => who).filter((who) => !people.some((one) => isSameName(one, who)));
    return [...people, ...others].map((who) => { const one = awaits.find((each) => isSameName(each.who, who)); return { who, time: one === undefined ? null : howLong(one.forMs + this._board.passed()) }; });
  });
  /** Those of them for whom there is no room. */
  protected readonly unseen = signal<readonly string[]>([]);
  /** The words of its stage are offered. They are said only when somebody presses. */
  protected readonly isOffered = computed(() => { const card = this.card(); return card !== null && !this.isBelow() && this._offers.wordsFor(card) !== null; });
  /** Or the person has sent words already, and they wait until its agent can hear them. */
  protected readonly tells = computed(() => {
    const waiting = this.card()?.terminal?.toSend;
    if (waiting === undefined) return { words: 'Tell the agent?', why: 'The words of this stage for its agent' };
    return { words: wantsAWord(waiting) ? 'Send your words now?' : 'Your words wait', why: whyItWaits(waiting) };
  });
  /** The stage its agent asks to go on to. Whoever stands below another one asks for nothing: its work is part of the work there. */
  protected readonly next = computed(() => { const card = this.card(); return card === null || this.isBelow() ? null : this._board.nextOf(card); });
  /** And that calls the person. It does not while it works on, and not when somebody else has the turn there. */
  protected readonly isReady = computed(() => { const terminal = this.card()?.terminal ?? null; return terminal !== null && reasonShown(terminal)?.kind === 'ready'; });
  /** What the person has pressed for, and nothing else takes its place while they write there. */
  protected readonly unfolds = signal<'offer' | 'wish' | null>(null);
  /** On the board it is asked in the card. */
  protected readonly naming = computed(() => { const naming = this.moves.naming(); return naming !== null && !this._board.isWanted() && naming.card.number === this.card()?.number ? naming : null; });

  /** Something to write in lies over the terminal. */
  protected readonly isUnfolded = computed(() => this.naming() !== null || (this.unfolds() === 'offer' && this.isOffered()) || (this.unfolds() === 'wish' && this.next() !== null));

  private readonly _board = inject(Board);
  private readonly _desk = inject(Desk);
  private readonly _cardMenu = inject(CardMenu);
  private readonly _menu = inject(Menu);
  private readonly _offers = inject(Offers);
  private readonly _trails = inject(Trails);
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** The person has moved the card to this stage here. What that has for its agent unfolds as soon as it is offered, and the keyboard stays with the agent. */
  private readonly _leads = signal<string | null>(null);
  private readonly _takesKeys = signal(true);
  /** The stage where the terminal in front works itself for the one above it; null when nobody has said so, or when it has a card. */
  private readonly _own = computed(() => {
    const terminal = this._desk.chosen();
    const at = terminal === null || !this.isBelow() ? null : this._board.told(terminal.address.number)?.at ?? null;
    return at !== null && at.workflow === this.card()?.at?.workflow ? at.stage : null;
  });
  /** Which card it is, where it stands and with whom. */
  private readonly _stand = computed(() => { const card = this.card(); return [`${card?.number} ${card?.at?.workflow}/${card?.at?.stage} ${this._own()}`, ...(card?.awaits ?? []).map(({ who }) => who)].join('\n'); });
  /** Where the person is: on the board, or in a terminal they have gone to. */
  private readonly _whereabouts = computed(() => `${this._board.isWanted()} ${this._desk.choices()}`);

  constructor() {
    // Whatever was begun here has come to an end when they are somewhere else.
    let before = untracked(this._whereabouts);
    effect(() => {
      const now = this._whereabouts();
      if (now !== before) untracked(() => { this._leave(); });
      before = now;
    });
    // The words of one stage are not those of the next.
    effect(() => {
      this._stand();
      this.unfolds.set(null);
    });
    effect(() => {
      const card = this.card();
      if (this._leads() === null || card?.offers !== true || placeOf(card) !== this._leads()) return;
      this._leads.set(null);
      this._takesKeys.set(false);
      this.unfolds.set('offer');
    });
    // What the person has sent waits without them, and lies over the terminal no more.
    const waits = computed(() => this.card()?.terminal?.toSend !== undefined);
    effect(() => { if (waits()) this.unfolds.set(null); });
    // Of many stages those are seen that it is about.
    afterRenderEffect(() => {
      this._stand();
      this._host.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
    afterRenderEffect(() => {
      this.awaited();
      this._look();
    });
    const room = new ResizeObserver(() => { this._look(); });
    afterNextRender(() => { room.observe(this._host); });
    inject(DestroyRef).onDestroy(() => { room.disconnect(); });
    // Whoever has opened it writes there. Escape is not for the agent then: that would stop its work.
    afterRenderEffect(() => { if (this.unfolds() !== null && this._takesKeys()) this._host.querySelector<HTMLElement>('g-offer input, g-wish .main')?.focus(); });
    // On the board its card takes the keyboard, and here the agent.
    afterRenderEffect(() => {
      if (this._board.isWanted() || this._board.wantsKeys() !== this.card()?.number) return;
      this._board.wantsKeys.set(null);
      this._desk.goOn();
    });
  }

  protected hintFor(stage: string, isHere: boolean): string {
    if (this.isBelow()) return isHere ? `\u201C${this._desk.chosen()?.name}\u201D works at this stage` : 'Press it if it works at this one';
    return isHere ? 'It is here. Press it for all that can be done with its card' : `Press it to move the terminal to \u201C${stage}\u201D`;
  }

  /** "49 min, 4 times. ", before what a press does; empty where the card was never. One that stands below another has no time of its own. */
  protected spent(card: Card, stage: string): string {
    const said = this.isBelow() ? null : this._trails.saidOf(card, stage);
    return said === null ? '' : `${said}. `;
  }

  /** To that stage, or to all that can be done with the card when it stands there already. */
  protected go(card: Card, stage: string, event: Event): void {
    const terminal = this._desk.chosen();
    if (this.isBelow() && terminal !== null && card.at !== null) { void this.moves.putPart(terminal, { workflow: card.at.workflow, stage }); return; }
    if (card.at === null || card.at.stage === stage) { this.ask(card, event); return; }
    this._board.wantsKeys.set(card.number);
    const at = { workflow: card.at.workflow, stage };
    this._leads.set(placeOf({ ...card, at }));
    void this.moves.put(card, { at });
  }

  protected ask(card: Card, { currentTarget }: Event): void {
    this._cardMenu.ask(card, currentTarget as Element);
  }

  /** The words of the stage unfold, or the keyboard is with the agent again. What was asked before lay in the same place. */
  protected turn({ number }: Card, what: 'offer' | 'wish'): void {
    this.moves.forget();
    this._takesKeys.set(true);
    this.unfolds.update((now) => (now === what ? null : what));
    if (this.unfolds() === null) this._board.wantsKeys.set(number);
  }

  /** Whoever has no room in the line of those who take part lies below it, and nobody sees that. */
  private _look(): void {
    const all = [...this._host.querySelectorAll<HTMLElement>('.person')];
    const line = Math.min(...all.map(({ offsetTop }) => offsetTop));
    const unseen = all.filter(({ offsetTop }) => offsetTop > line).map(({ dataset }) => dataset.who ?? '');
    if (unseen.join('\n') !== this.unseen().join('\n')) this.unseen.set(unseen);
  }

  private _leave(): void {
    this.unfolds.set(null);
    this._leads.set(null);
    this._menu.asked.set(null);
    this.moves.forget();
  }
}
