import { Injectable, inject } from '@angular/core';
import type { Spot } from '@gripterm/core';
import type { LaneView } from '@gripterm/protocol';
import { keysOf } from '../look/this-system';
import { Board } from './board';
import { type Card, isAt, nameOf } from './cards';
import { type Item, Menu } from './menu';
import { Moves } from './moves';

/** What can be done with a card: the stages it can go to come first, by their numbers. */
@Injectable()
export class CardMenu {
  private readonly _board = inject(Board);
  private readonly _menu = inject(Menu);
  private readonly _moves = inject(Moves);

  /** `beside` is the button it opens at. Without a lane it is the one where the card stands, or the first. */
  public ask(card: Card, beside: Element, lane = this._laneFor(card)): void {
    this._board.chosen.set(card.number);
    this._menu.ask(lane === undefined ? nameOf(card) : `${nameOf(card)} \u2192 ${lane.workflow?.name ?? lane.id}`, [...this._stages(card, lane), ...this._others(card, beside, lane), null, ...this._deeds(card)], beside);
  }

  private _laneFor({ at }: Card): LaneView | undefined {
    const lanes = this._board.lanes().filter(({ workflow }) => workflow !== null);
    return lanes.find(({ id }) => id === at?.workflow) ?? lanes[0];
  }

  private _stages(card: Card, lane: LaneView | undefined): readonly Item[] {
    if (lane === undefined) return [];
    return (lane.workflow?.stages ?? []).map(({ id, name }, place) => {
      const isHere = isAt(card, lane.id, id);
      return { number: place + 1, words: name, isOff: isHere, ...(isHere ? { more: 'it is here' } : {}), act: () => { this._put(card, { workflow: lane.id, stage: id }); } };
    });
  }

  private _others(card: Card, beside: Element, lane: LaneView | undefined): readonly (Item | null)[] {
    const others = this._board.lanes().filter((one) => one !== lane && one.workflow !== null);
    return others.length === 0 ? [] : [null, ...others.map((other) => ({ words: other.workflow?.name ?? other.id, more: 'another workflow', act: (): void => { this.ask(card, beside, other); } }))];
  }

  private _deeds(card: Card): readonly Item[] {
    if (card.terminal === null) return [{ words: 'Take it off the board', act: () => { void this._moves.takeOff(card); } }];
    return [
      ...(card.at === null ? [] : [{ words: 'In no workflow', act: (): void => { this._put(card, null); } }]),
      { words: 'Close the terminal', more: keysOf('Alt+X'), act: () => { this._moves.close(card); } },
    ];
  }

  private _put(card: Card, at: Spot | null): void {
    this._board.wantsKeys.set(card.number);
    void this._moves.put(card, at);
  }
}
