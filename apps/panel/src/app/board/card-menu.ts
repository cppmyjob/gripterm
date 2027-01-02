import { Injectable, inject } from '@angular/core';
import { type Spot, isSameName } from '@gripterm/core';
import type { LaneView } from '@gripterm/protocol';
import { keysOf } from '../look/this-system';
import { howLong } from '../terminals/words';
import { Board } from './board';
import { type Card, callsOf, isAt, isForLater, nameOf } from './cards';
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
    this._menu.ask(lane === undefined ? nameOf(card) : `${nameOf(card)} \u2192 ${lane.workflow?.name ?? lane.id}`, [...this._stages(card, lane), ...this._others(card, beside, lane), null, ...this._turns(card), null, ...this._deeds(card)], beside, () => { this._board.wantsKeys.set(card.number); });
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

  /** Whose turn it is there. Of what somebody is waited for it can be said again: then what has been asked since is theirs too. */
  private _turns(card: Card): readonly Item[] {
    const [people, isCalling] = [this._board.peopleAt(card), callsOf(card)];
    const isAwaited = (who: string): boolean => card.awaits.some((one) => isSameName(one.who, who));
    const says = (who: string, isOver: boolean) => (): void => { void this._moves.waitFor(card, who, isOver); };
    return [
      ...(isCalling ? card.awaits.slice(0, 1).map(({ who }) => ({ words: `Pass this on to ${who} too`, act: says(who, false) })) : []),
      ...people.filter((who) => !isAwaited(who)).map((who) => ({ words: `Waits for ${who}`, act: says(who, false) })),
      ...card.awaits.map(({ who, forMs }) => ({ words: `Waits no longer for ${who}`, more: howLong(forMs + this._board.passed()), act: says(who, true) })),
      { words: people.length === 0 ? 'Waits for\u2026' : 'Waits for something else\u2026', act: () => { this._moves.askWhat(card); } },
    ];
  }

  private _deeds(card: Card): readonly Item[] {
    const nowhere = card.at === null ? [] : [{ words: 'In no workflow', act: (): void => { this._put(card, null); } }];
    const off = { words: 'Take it off the board', act: (): void => { void this._moves.takeOff(card); } };
    if (isForLater(card)) return [{ words: 'Start', act: () => { void this._moves.goOn(card, false); } }, ...nowhere, off];
    if (card.terminal === null) return [...(card.at === null ? [] : [{ words: 'Done', act: (): void => { void this._moves.finish(card); } }]), off];
    // Above a terminal stands a button for that.
    return [...nowhere, ...(this._board.isWanted() ? [{ words: 'Close the terminal', more: keysOf('Alt+X'), act: (): void => { this._moves.close(card); } }] : [])];
  }

  private _put(card: Card, at: Spot | null): void {
    this._board.wantsKeys.set(card.number);
    void this._moves.put(card, { at });
  }
}
