import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Board } from './board';
import type { Card } from './cards';

const placeOf = ({ at }: Pick<Card, 'at'>): string => `${at?.workflow}/${at?.stage}`;

/** Which cards the person has found moved by their agents. Once they have looked at one and go on to another they know of it. */
@Injectable()
export class Sights {
  private readonly _board = inject(Board);
  /** By the number of a card, where it stood when they have seen that. */
  private readonly _seen = signal<ReadonlyMap<number, string>>(new Map());
  /** The one they look at now. */
  private _at: number | null = null;

  constructor() {
    effect(() => {
      const now = this._board.isWanted() ? this._board.chosen() : null;
      const before = this._at;
      this._at = now;
      const card = untracked(() => this._board.find(before));
      if (now !== null && before !== now && card !== null) this._seen.update((seen) => new Map([...seen, [card.number, placeOf(card)]]));
    });
    // When it goes on from there that is something new, also when it comes back to the same stage.
    effect(() => {
      const places = new Map(this._board.cards().map((card) => [card.number, placeOf(card)]));
      const old = [...untracked(this._seen)].filter(([number, place]) => places.get(number) !== place).map(([number]) => number);
      if (old.length > 0) this._seen.update((seen) => new Map([...seen].filter(([number]) => !old.includes(number))));
    });
  }

  /** Its agent has moved it, and they may not know that. */
  public isNew(card: Card): boolean {
    return card.moved !== undefined && this._seen().get(card.number) !== placeOf(card);
  }
}
