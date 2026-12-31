import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Board } from './board';
import type { Card } from './cards';
import { OTHER } from './columns';
import { Moves } from './moves';
import { type Point, type Target, targetAt } from './where';

/** A hand is never quite still. What moves less than this is a press. */
const HOLDS = 6;
/** Near its edge the board rolls on, so many points with every picture. */
const NEAR = 46;
const ROLLS = 9;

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
  private _hand = new AbortController();
  private _at: Point = { x: 0, y: 0 };
  /** The card where the last press has begun, as long as nothing else came of it. */
  private _pressed: number | null = null;

  constructor() {
    const [window, gone] = [this._document.defaultView, new AbortController()];
    // Before anybody else hears of it: a press that never comes to a card is none on it.
    window?.addEventListener('pointerdown', () => { this._pressed = null; }, { capture: true, signal: gone.signal });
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
  public begin({ button, pointerType, clientX: x, clientY: y }: PointerEvent, card: Card, from: Element, place: HTMLElement): void {
    if (button !== 0) return;
    this._pressed = card.number;
    if (pointerType === 'touch') return;
    this.drop();
    const { left, top, width } = from.getBoundingClientRect();
    this._hand = new AbortController();
    const [window, { signal: gone }] = [this._document.defaultView, this._hand];
    window?.addEventListener('pointermove', ({ clientX, clientY }) => {
      this._at = { x: clientX, y: clientY };
      if (this.ghost() === null && Math.hypot(clientX - x, clientY - y) < HOLDS) return;
      if (this.ghost() === null) this._lift(place);
      this.ghost.set({ card, left: left + clientX - x, top: top + clientY - y, width });
      this._look(card);
    }, { signal: gone });
    window?.addEventListener('pointerup', () => { this._letGo(card); }, { signal: gone });
    window?.addEventListener('pointercancel', () => { this.drop(); }, { signal: gone });
    window?.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || this.ghost() === null) return;
      event.preventDefault();
      event.stopPropagation();
      this.drop();
    }, { capture: true, signal: gone });
  }

  /** It stays where it was. */
  public drop(): void {
    this._hand.abort();
    this.ghost.set(null);
    this.target.set(null);
    this._board.isCarrying.set(false);
  }

  private _lift(place: HTMLElement): void {
    this._pressed = null;
    this._board.isCarrying.set(true);
    this._roll(place, this._hand.signal);
  }

  private _look({ number }: Card): void {
    this.target.set(targetAt(this._document, this._at, number));
  }

  private _letGo(card: Card): void {
    const [target, isLifted] = [this.target(), this.ghost() !== null];
    this.drop();
    if (!isLifted || target === null) return;
    const { at, before, who } = target;
    // In the last column it waits for something already, and that is not asked again.
    void this._moves.put(card, { at, ...(before === undefined ? {} : { before }), ...(who === undefined || (who === OTHER && this._board.columnOf(card) === OTHER) ? {} : { who }) });
  }

  /** Also while the mouse rests there. */
  private _roll(place: HTMLElement, gone: AbortSignal): void {
    const ghost = this.ghost();
    const { top, bottom } = place.getBoundingClientRect();
    const before = place.scrollTop;
    if (this._at.y > bottom - NEAR) place.scrollTop += ROLLS;
    else if (this._at.y < top + NEAR) place.scrollTop -= ROLLS;
    if (ghost !== null && place.scrollTop !== before) this._look(ghost.card);
    this._document.defaultView?.requestAnimationFrame(() => { if (!gone.aborted) this._roll(place, gone); });
  }
}
