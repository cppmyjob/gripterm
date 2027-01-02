import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Hand } from '../look/hand';
import { Board } from './board';
import type { Card } from './cards';
import { OTHER } from './columns';
import { Moves } from './moves';
import { type Target, targetAt } from './where';

/** A card in the hand of the person, as the mouse has it. */
interface Ghost {
  readonly card: Card;
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

/** Somebody carries a card with the mouse: to a stage, between other cards, into another workflow. */
@Injectable()
export class Carry {
  public readonly ghost = signal<Ghost | null>(null);
  public readonly target = signal<Target | null>(null);

  private readonly _board = inject(Board);
  private readonly _moves = inject(Moves);
  private readonly _document = inject(DOCUMENT);
  private readonly _hand = new Hand(this._document);
  /** The card where the last press has begun, as long as nothing else came of it. */
  private _pressed: number | null = null;

  constructor() {
    const gone = new AbortController();
    // Before anybody else hears of it: a press that never comes to a card is none on it.
    this._document.defaultView?.addEventListener('pointerdown', () => { this._pressed = null; }, { capture: true, signal: gone.signal });
    inject(DestroyRef).onDestroy(() => {
      gone.abort();
      this.drop();
    });
  }

  /** Whether the click that comes now was a press on this card from its beginning. To mark a text and to let go beside it is none, and neither is to carry something. */
  public wasPressed({ number }: Card): boolean {
    const isIt = this._pressed === number;
    this._pressed = null;
    return isIt;
  }

  /** Pressed on a card. It is lifted when the mouse goes away with it. `place` is the part that rolls. */
  public begin(event: PointerEvent, card: Card, from: Element, place: HTMLElement): void {
    if (event.button !== 0) return;
    this._pressed = card.number;
    if (event.pointerType === 'touch') return;
    const { left, top, width } = from.getBoundingClientRect();
    this._hand.take(event, place, {
      lifts: () => {
        this._pressed = null;
        this._board.isCarrying.set(true);
      },
      moves: (at, way) => {
        this.ghost.set({ card, left: left + way.x, top: top + way.y, width });
        this.target.set(targetAt(this._document, at, card.number));
      },
      letsGo: () => { this._letGo(card); },
      drops: () => { this._forget(); },
    });
  }

  /** It stays where it was. */
  public drop(): void {
    this._hand.drop();
  }

  private _forget(): void {
    this.ghost.set(null);
    this.target.set(null);
    this._board.isCarrying.set(false);
  }

  private _letGo(card: Card): void {
    const target = this.target();
    this._forget();
    if (target === null) return;
    const { at, before, who } = target;
    // In the last column it waits for something already, and that is not asked again.
    void this._moves.put(card, { at, ...(before === undefined ? {} : { before }), ...(who === undefined || (who === OTHER && this._board.columnOf(card) === OTHER) ? {} : { who }) });
  }
}
