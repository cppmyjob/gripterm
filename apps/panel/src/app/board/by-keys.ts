import { DOCUMENT, Injectable, inject } from '@angular/core';
import type { Spot } from '@gripterm/core';
import { Board } from './board';
import { CardMenu } from './card-menu';
import type { Card } from './cards';
import { Moves } from './moves';
import { neighbour } from './where';

/** These have keys of their own. */
const OWN_KEYS = 'input, textarea, select, button:not(.title), [role=menu], [role=alertdialog], [role=separator]';
const STEPS: Readonly<Record<string, number>> = { ArrowUp: -1, ArrowDown: 1 };

const isHeldWithAnother = ({ altKey, ctrlKey, metaKey }: KeyboardEvent): boolean => altKey || ctrlKey || metaKey;

/** What the keys do on the board: the arrows go from card to card, and with Shift they carry one. */
@Injectable()
export class ByKeys {
  private readonly _document = inject(DOCUMENT);
  private readonly _board = inject(Board);
  private readonly _moves = inject(Moves);
  private readonly _menu = inject(CardMenu);
  /** Carried by the keys, and Shift is still held. The place where it is let go counts, and all on the way does not. */
  private _carried: Card | null = null;

  /** True when somebody has done something with this key. */
  public pressed(event: KeyboardEvent): boolean {
    const { key, code, target, shiftKey } = event;
    if (isHeldWithAnother(event) || !(target instanceof Element) || target.closest(OWN_KEYS) !== null) return false;
    if (code === 'KeyM' && !shiftKey) return this._ask();
    if (!key.startsWith('Arrow')) return false;
    if (shiftKey) this._carry(STEPS[key] ?? 0);
    else this._go(key);
    return true;
  }

  /** Shift is let go, or the window is another one. */
  public letGo(): void {
    const [card, move] = [this._carried, this._board.move()];
    this._carried = null;
    if (card === null || move?.number !== card.number) return;
    const isBack = card.at?.workflow === move.at?.workflow && card.at?.stage === move.at?.stage;
    if (isBack) this._board.move.set(null);
    else void this._moves.put(card, move.at);
    this._board.wantsKeys.set(card.number);
  }

  private _ask(): boolean {
    const card = this._board.find(this._board.chosen());
    const button = card === null ? null : this._elementOf(card.number)?.querySelector('.move') ?? null;
    if (card !== null && button !== null) this._menu.ask(card, button);
    return card !== null;
  }

  private _go(key: string): void {
    const cards = [...this._document.querySelectorAll<HTMLElement>('g-board [data-lane] [data-card]')];
    const next = neighbour(cards, cards.find((one) => Number(one.dataset.card) === this._board.chosen()), key);
    if (next === undefined) return;
    this._board.chosen.set(Number(next.dataset.card));
    this._board.wantsKeys.set(this._board.chosen());
  }

  /** One stage up or down in its lane. It is seen there at once, and the program hears of it when Shift is let go. */
  private _carry(by: number): void {
    const card = this._board.find(this._board.chosen());
    const next = card === null || by === 0 ? null : this._stageAfter(card, by);
    if (card === null || next === null) return;
    this._carried ??= card;
    this._board.move.set({ number: card.number, at: next });
    this._board.wantsKeys.set(card.number);
  }

  /** Null when there is none in its lane, or when it stands in none. */
  private _stageAfter({ at }: Card, by: number): Spot | null {
    const stages = this._board.lanes().find(({ id }) => id === at?.workflow)?.workflow?.stages ?? [];
    const next = stages[stages.findIndex(({ id }) => id === at?.stage) + by];
    return at === null || next === undefined ? null : { workflow: at.workflow, stage: next.id };
  }

  private _elementOf(number: number): Element | null {
    return this._document.querySelector(`g-board [data-lane] [data-card="${number}"]`);
  }
}
