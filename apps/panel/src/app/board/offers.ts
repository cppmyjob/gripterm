import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Desk } from '../desk/desk';
import { Board } from './board';
import type { Card } from './cards';

/** The slowest agent has shown after 1.2 s that it works on what was sent. */
const TAKEN_UP_WITHIN_MS = 6000;

/** What has come of words that were sent. */
interface Sent {
  /** Null as long as they are on their way. */
  readonly at: number | null;
  readonly refused: string | null;
}

/** A card that is not to go on yet. Once its agent has come to rest, whatever it does next is an answer to what was missing. */
interface Held {
  readonly key: string;
  /** What its agent had asked for. Another wish is a new one. */
  readonly wish: Card['wish'];
  readonly hasRested: boolean;
}

/** The words of a stage for the agent of a card that has come there: as the person has written them, and what has come of them. Nothing goes before they press. */
@Injectable()
export class Offers {
  private readonly _board = inject(Board);
  private readonly _desk = inject(Desk);
  /** By the card and its stage: at the next one other words are offered. */
  private readonly _written = signal<ReadonlyMap<string, string>>(new Map());
  private readonly _sent = signal<ReadonlyMap<string, Sent>>(new Map());
  /** The card that is not to go on yet, and where it stands. The person can say what is still to be done. */
  private readonly _held = signal<Held | null>(null);
  private readonly _offered = computed(() => new Set(this._board.cards().filter((card) => card.offers === true || this.isHeld(card)).map((card) => this._keyOf(card))));

  constructor() {
    // What is not offered any more is forgotten: the next time it is offered anew.
    effect(() => {
      const offered = this._offered();
      untracked(() => { for (const one of [this._written, this._sent]) this._keep(one, offered); });
    });
    // Nobody has to ask any more what is missing when the card has gone on, when its agent asks anew, or when it has got to work again.
    effect(() => {
      const held = this._held();
      if (held !== null) this._held.set(this._heldNow(held));
    });
  }

  /** It is asked what is still to be done there. */
  public isHeld(card: Card): boolean {
    return card.terminal !== null && this._held()?.key === this._keyOf(card);
  }

  public hold(card: Card): void {
    this._held.set({ key: this._keyOf(card), wish: card.wish, hasRested: false });
  }

  /** What its agent would hear; null when nothing is offered there. */
  public wordsFor(card: Card): string | null {
    if (this.isHeld(card)) return this._written().get(this._keyOf(card)) ?? '';
    const say = this._board.stageOf(card)?.say ?? '';
    return card.offers === true && card.terminal !== null && say !== '' ? this._written().get(this._keyOf(card)) ?? say : null;
  }

  public isUnderWay(card: Card): boolean {
    return this._sent().get(this._keyOf(card))?.at === null;
  }

  /** Why they are still here although they were sent; null when they were not, or may still be taken up. */
  public whyStill(card: Card): string | null {
    const sent = this._sent().get(this._keyOf(card));
    if (sent === undefined || sent.at === null) return null;
    return sent.refused ?? (this._desk.clock().now - sent.at > TAKEN_UP_WITHIN_MS ? 'Its agent has not begun to work on that. Have a look at its terminal.' : null);
  }

  public write(card: Card, words: string): void {
    this._written.update((all) => new Map([...all, [this._keyOf(card), words]]));
  }

  public async send(card: Card): Promise<void> {
    const [key, text] = [this._keyOf(card), this.wordsFor(card) ?? ''];
    this._sent.update((all) => new Map([...all, [key, { at: null, refused: null }]]));
    const { refused } = await this._desk.ask({ kind: 'put', terminal: card.address, text: text.trim(), send: true });
    this._sent.update((all) => new Map([...all, [key, { at: Date.now(), refused }]]));
    // What a stage offers the program takes away. This nobody knows of but the window.
    if (refused === null) this._held.update((held) => (held?.key === key ? null : held));
  }

  public drop(card: Card): void {
    if (this.isHeld(card)) this._held.set(null);
    else void this._desk.ask({ kind: 'drop-offer', terminal: card.address });
  }

  /** The very same when nothing has changed. */
  private _heldNow(held: Held): Held | null {
    const { terminal = null, wish } = this._board.cards().find((one) => this._keyOf(one) === held.key) ?? {};
    if (terminal === null || (wish !== undefined && wish !== held.wish)) return null;
    const isAtWork = terminal.state.kind === 'working';
    if (held.hasRested) return isAtWork ? null : held;
    return isAtWork ? held : { ...held, hasRested: true };
  }

  private _keyOf({ number, at }: Card): string {
    return `${number} ${at?.workflow}/${at?.stage}`;
  }

  private _keep(all: typeof this._written | typeof this._sent, offered: ReadonlySet<string>): void {
    if ([...all().keys()].some((key) => !offered.has(key))) (all as typeof this._written).update((known) => new Map([...known].filter(([key]) => offered.has(key))));
  }
}
