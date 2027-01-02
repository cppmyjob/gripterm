import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import { type BoardArrangement, mainsOf } from '@gripterm/core';
import type { BoardLetter, CardView, WorkflowView } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { type Card, type Move, type Stand, cardsOf, isAt, lanesIn, standsOf, withMove } from './cards';
import { holderOf } from './columns';

/** A mouse that has not moved for so long rests. */
const RESTS_AFTER_MS = 2000;
const NEVER_OPENED: BoardArrangement = { open: false, folded: [], order: [] };

/** What the page knows about the board of workflows, and how it looks in this window. */
@Injectable()
export class Board {
  /** The person wants to see it. While they write a new terminal it steps aside. */
  public readonly isWanted = computed(() => this._looks().open);
  public readonly lanes = computed(() => lanesIn(this._letter()?.lanes ?? [], this._looks().order));
  public readonly folded = computed(() => new Set(this._looks().folded));
  /** Where every card stands. */
  public readonly stands = computed(() => { const move = this.move(); return move === null ? this._settled() : withMove(this._settled(), move); });
  public readonly cards = computed(() => cardsOf(this.stands(), this._desk.terminals(), this._letter()));
  /** The last one the person had to do with. */
  public readonly chosen = signal<number | null>(null);
  /** The lane that is changed row by row now. */
  public readonly changing = signal<string | null>(null);
  /** The one that is outlined: the keys are for it. In a folded lane nobody sees one, and neither in one that is changed. */
  public readonly outlined = computed(() => {
    const card = this.find(this.chosen());
    const lane = card?.at?.workflow ?? '';
    return this.folded().has(lane) || this.changing() === lane ? null : card;
  });
  /** This one takes the keyboard as soon as it is there. */
  public readonly wantsKeys = signal<number | null>(null);
  /** The person has put a card somewhere, and the program has not heard of it yet. */
  public readonly move = signal<Move | null>(null);
  /** The mouse is on a line that stands apart from its card, or on a card: the other one is shown with it. */
  public readonly kin = signal<number | null>(null);
  /** They carry one now. */
  public readonly isCarrying = signal(false);
  /** The person has given an agent a command, and its card has gone after that. Null when they have done something else since. */
  public readonly followed = computed(() => this._letter()?.step ?? null);
  /** So long ago the program has said all this. */
  public readonly passed = computed(() => Math.max(0, this._desk.clock().now - this._heardAt()));
  /** Where it was scrolled to when the person has left it. */
  public scrolledTo = 0;
  /** When the board has given way to a terminal, or a terminal to the board. */
  public switchedAt = -Infinity;

  private readonly _desk = inject(Desk);
  private readonly _connection = inject(CONNECTION);
  private readonly _letter = signal<BoardLetter | null>(null);
  private readonly _heardAt = signal(0);
  private readonly _looks = signal(NEVER_OPENED);
  /** The stages where all closed cards are seen, as long as this window is open. */
  private readonly _unfolded = signal<ReadonlySet<string>>(new Set());
  private readonly _movedAt = signal<number | null>(null);
  private readonly _isMoving = computed(() => { const at = this._movedAt(); return at !== null && this._desk.clock().now - at < RESTS_AFTER_MS; });
  /** What others move, and what is new, waits while the mouse is on its way to a card or carries one. */
  private readonly _settled = linkedSignal<{ readonly now: readonly Stand[]; readonly waits: boolean }, readonly Stand[]>({
    source: () => ({ now: standsOf(this._desk.terminals(), this._letter()), waits: this._isMoving() || this.isCarrying() }),
    computation: ({ now, waits }, before) => (waits && before !== undefined ? before.value.filter(({ number }) => now.some((one) => one.number === number)) : now),
  });
  private _isArranged = false;
  private _pointedAt: object | null = null;

  constructor() {
    this._connection.onLetter((letter) => {
      if (letter.kind === 'board') {
        this._heardAt.set(Date.now());
        this._letter.set(letter);
      }
      // As the person has left it. From then on this window knows best how it looks.
      if (letter.kind === 'settings' && !this._isArranged) this._looks.set(letter.settings.board ?? NEVER_OPENED);
    });
  }

  /** It stands as it was left, and the card of the terminal in front is outlined. */
  public open(): void {
    const [terminal] = this._desk.group();
    this._switch(true);
    this.chosen.set(terminal?.address.number ?? null);
    this.wantsKeys.set(this.outlined()?.number ?? null);
  }

  /** To a terminal, or to something about one. */
  public leave(): void {
    if (this.isWanted()) this._switch(false);
  }

  public fold(lane: string): void {
    const { folded } = this._looks();
    this._arrange({ folded: folded.includes(lane) ? folded.filter((one) => one !== lane) : [...folded, lane] });
  }

  /** All closed cards of that stage are seen, or only the last ones again. */
  public unfold(lane: string, stage: string): void {
    const at = `${lane}/${stage}`;
    this._unfolded.update((all) => new Set(all.has(at) ? [...all].filter((one) => one !== at) : [...all, at]));
  }

  public isUnfolded(lane: string, stage: string): boolean {
    return this._unfolded().has(`${lane}/${stage}`);
  }

  /** The lane goes one place up or down. */
  public shift(lane: string, by: -1 | 1): void {
    const order = this.lanes().map(({ id }) => id);
    const [from, to] = [order.indexOf(lane), order.indexOf(lane) + by];
    if (to >= 0 && to < order.length) this._arrange({ order: order.toSpliced(from, 1).toSpliced(to, 0, lane) });
  }

  /** The lane stands above that one, or below all others. */
  public put(lane: string, before: string | null): void {
    const others = this.lanes().map(({ id }) => id).filter((id) => id !== lane);
    const place = before === null ? -1 : others.indexOf(before);
    this._arrange({ order: others.toSpliced(place === -1 ? others.length : place, 0, lane) });
  }

  /** The lane stands above all others. */
  public lead(lane: string): void {
    this._arrange({ order: [lane, ...this.lanes().map(({ id }) => id).filter((id) => id !== lane)] });
  }

  public find(number: number | null): Card | null {
    return this.cards().find((card) => card.number === number) ?? null;
  }

  /** Those who take part where this card stands. */
  public peopleAt({ at }: Pick<Card, 'at'>): readonly string[] {
    return this.lanes().find(({ id }) => id === at?.workflow)?.workflow?.people ?? [];
  }

  /** What the program has said of this one the last, also when it stands below another. */
  public told(number: number): CardView | null {
    return this._letter()?.cards.find(({ address }) => address.number === number) ?? null;
  }

  /** The stage where this card stands; null when it stands at none. */
  public stageOf({ at }: Pick<Card, 'at'>): WorkflowView['stages'][number] | null {
    return this.lanes().find(({ id }) => id === at?.workflow)?.workflow?.stages.find(({ id }) => id === at?.stage) ?? null;
  }

  /** The stage its agent asks to go on to; null when it asks for nothing. */
  public nextOf({ at, wish }: Pick<Card, 'at' | 'wish'>): WorkflowView['stages'][number] | null {
    return at === null || wish === undefined ? null : this.stageOf({ at: { ...at, stage: wish.stage } });
  }

  /** In whose column it stands; null in the own one. */
  public columnOf(card: Card): string | null {
    return holderOf(card, { people: this.peopleAt(card) });
  }

  /** So many cards stand at this stage, closed ones too. Whoever stands below another one has none. */
  public standingAt(lane: string, stage: string): number {
    const mains = new Set(mainsOf(this._desk.terminals()).map(({ address }) => address.number));
    return (this._letter()?.cards ?? []).filter((card) => isAt(card, lane, stage) && (card.closed !== null || mains.has(card.address.number))).length;
  }

  /** The person is led to this card. Its lane may be folded, or may be changed just now. */
  public show({ number, at }: Card): void {
    if (at !== null && this.folded().has(at.workflow)) this.fold(at.workflow);
    this.changing.update((lane) => (lane === at?.workflow ? null : lane));
    this.chosen.set(number);
    this.wantsKeys.set(number);
  }

  /** The mouse is on this thing, and that belongs to the card with this number. */
  public points(at: object, number: number): void {
    this._pointedAt = at;
    this.kin.set(number);
  }

  /** The mouse has left it, or it is gone from under it. One where the mouse is not says nothing with that. */
  public leaves(at: object): void {
    if (this._pointedAt !== at) return;
    this._pointedAt = null;
    this.kin.set(null);
  }

  /** The mouse is on its way. */
  public moves(): void {
    if (this.move() === null) this._movedAt.set(Date.now());
  }

  /** The mouse is somewhere else, or the person has done something themselves: everything stands where it belongs now. */
  public rests(): void {
    this._movedAt.set(null);
    // From here on it is so, and not only when somebody looks: the mouse may move again before that.
    this._settled();
  }

  private _switch(open: boolean): void {
    this.switchedAt = Date.now();
    this.rests();
    this._arrange({ open });
  }

  private _arrange(change: Partial<BoardArrangement>): void {
    this._isArranged = true;
    this._looks.update((looks) => ({ ...looks, ...change }));
    this._connection.send({ kind: 'arrange-board', board: this._looks() });
  }
}
