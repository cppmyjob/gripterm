import { DOCUMENT, Injectable, inject } from '@angular/core';
import type { Spot } from '@gripterm/core';
import { Board } from './board';
import { CardMenu } from './card-menu';
import { type Card, type Move, isAt } from './cards';
import { OTHER } from './columns';
import { Moves } from './moves';
import { neighbour } from './where';

/** These have keys of their own. */
const OWN_KEYS = 'input, textarea, select, button:not(.title), [role=menu], [role=alertdialog], [role=separator]';
const STEPS: Readonly<Record<string, number>> = { ArrowUp: -1, ArrowDown: 1 };
/** To the column of the one before, or of the next. */
const TURNS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

const isHeldWithAnother = ({ altKey, ctrlKey, metaKey }: KeyboardEvent): boolean => altKey || ctrlKey || metaKey;

/** What the keys do on the board: the arrows go from card to card, and with Shift they carry one: up and down to another stage, to the side to somebody else. */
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
    if (shiftKey) this._carry(key);
    else this._go(key);
    return true;
  }

  /** Shift is let go, or the window is another one. */
  public letGo(): void {
    const [card, move] = [this._carried, this._board.move()];
    this._carried = null;
    if (card === null || move?.number !== card.number) return;
    if (this._isBack(card, move)) this._board.move.set(null);
    else void this._moves.put(card, { at: move.at, who: move.who });
    this._board.wantsKeys.set(card.number);
  }

  /** They have carried it to and fro, and it stands where it stood. */
  private _isBack(card: Card, { at, who }: Move): boolean {
    const isThere = at === null ? card.at === null : isAt(card, at.workflow, at.stage);
    return isThere && (who === undefined || who === this._columnOf(card));
  }

  private _ask(): boolean {
    const card = this._board.outlined();
    const button = card === null ? null : this._elementOf(card.number)?.querySelector('.move') ?? null;
    if (card !== null && button !== null) this._menu.ask(card, button);
    return card !== null;
  }

  private _go(key: string): void {
    // Some may still be on their way to where they stand now.
    for (const way of this._document.querySelector('g-board')?.getAnimations({ subtree: true }) ?? []) way.finish();
    const cards = [...this._document.querySelectorAll<HTMLElement>('g-board [data-lane] [data-card]')];
    const next = neighbour(cards, cards.find((one) => Number(one.dataset.card) === this._board.outlined()?.number), key);
    if (next === undefined) return;
    this._board.chosen.set(Number(next.dataset.card));
    this._board.wantsKeys.set(this._board.chosen());
    // The mouse may lie on another one, and it is this one they want to know of.
    this._board.kin.set(null);
  }

  /** One stage up or down in its lane, or one column to the side. It is seen there at once, and the program hears of it when Shift is let go. */
  private _carry(key: string): void {
    const card = this._board.outlined();
    const next = card === null || card.at === null ? null : this._next(card, key);
    if (card === null || next === null) return;
    if (this._carried === null) this._moves.forget();
    this._carried ??= card;
    const before = this._board.move();
    this._board.move.set({ number: card.number, at: card.at, who: before?.number === card.number ? before.who : undefined, ...next });
    this._board.wantsKeys.set(card.number);
  }

  private _next(card: Card, key: string): Pick<Move, 'who'> | { readonly at: Spot } | null {
    if (key in TURNS) return this._columnAfter(card, TURNS[key] ?? 0);
    const at = this._stageAfter(card, STEPS[key] ?? 0);
    return at === null ? null : { at };
  }

  /** Beside the person those who take part. What something else is that it waits for no arrow can say, so to the right of them there is nothing. */
  private _columnAfter(card: Card, by: number): Pick<Move, 'who'> | null {
    const all = [null, ...this._board.peopleAt(card)];
    const column = this._columnOf(card);
    const who = all[(column === OTHER ? all.length : all.indexOf(column)) + by];
    return who === undefined ? null : { who };
  }

  private _columnOf(card: Card): string | null {
    return this._board.columnOf(card);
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
