import { Injectable, computed, inject } from '@angular/core';
import { isSameName } from '@gripterm/core';
import type { CardView, SpentView } from '@gripterm/protocol';
import { howLong } from '../terminals/words';
import { Board } from './board';
import type { Card } from './cards';
import { columnFor } from './columns';

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const ENDINGS: Readonly<Record<string, string>> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
const ORDINAL = new Intl.PluralRules('en', { type: 'ordinal' });
/** "4th". */
export const nth = (count: number): string => `${count}${ENDINGS[ORDINAL.select(count)]}`;

/** As the list says it, but of one hour and nearly two it is told which. */
export function spelled(ms: number): string {
  const minutes = Math.floor((ms % HOUR) / MINUTE);
  return ms < HOUR || ms >= DAY || minutes === 0 ? howLong(ms) : `${Math.floor(ms / HOUR)} h ${minutes} min`;
}

/** So long a card was at a stage until now, and so often. */
interface Spent extends SpentView {
  /** It stands there. */
  readonly isNow: boolean;
}

/** What lies behind a card: how long it was at each stage of its workflow, how often, and for whom the person has waited there. */
@Injectable()
export class Trails {
  private readonly _board = inject(Board);
  /** The stages show the way of one card: of the one under the mouse, or else of the outlined one. */
  private readonly _shown = computed(() => this._told((this._board.find(this._board.kin()) ?? this._board.outlined())?.number ?? null));

  /** "49 min ×4", while a card of this lane shows its way; null where that has never been. */
  public shownAt(lane: string, stage: string): { readonly words: string; readonly isNow: boolean } | null {
    const spent = this._spent(this._shown(), lane, stage);
    return spent === null ? null : { words: `${spelled(spent.ms)}${spent.times === 1 ? '' : ` \u00D7${spent.times}`}`, isNow: spent.isNow };
  }

  /** How long the person has waited there for whoever has this column, by the same card. */
  public shownWith(lane: string, stage: string, column: string): string | null {
    const card = this._shown();
    const { waited = [], isNow = false } = this._spent(card, lane, stage) ?? {};
    const people = this._board.peopleAt({ at: { workflow: lane, stage } });
    const isIn = ({ who }: { readonly who: string }): boolean => columnFor({ people }, who) === column;
    const ms = waited.filter(isIn).reduce((sum, one) => sum + one.ms, 0);
    if (ms === 0) return null;
    return spelled(ms + (isNow && card?.awaits.some(isIn) === true ? this._board.passed() : 0));
  }

  /** "49 min, 4 times": what is said of a stage above the terminal of this card; null when it was never there. */
  public saidOf({ number, at }: Card, stage: string): string | null {
    const spent = at === null ? null : this._spent(this._told(number), at.workflow, stage);
    return spent === null ? null : `${spelled(spent.ms)}${spent.times === 1 ? '' : `, ${spent.times} times`}`;
  }

  /** "4th time", when it has come to its stage as often as the person wants to be told. */
  public comesAgain({ number, at }: Card): string | null {
    const [most, times] = [this._board.stageOf({ at })?.tooOften ?? null, at === null ? 0 : this._spent(this._told(number), at.workflow, at.stage)?.times ?? 0];
    return most === null || times < most ? null : `${nth(times)} time`;
  }

  private _told(number: number | null): CardView | null {
    return number === null ? null : this._board.told(number);
  }

  private _spent(card: CardView | null, lane: string, stage: string): Spent | null {
    const there = card?.at?.workflow === lane ? card.spent?.find((one) => isSameName(one.stage, stage)) : undefined;
    if (there === undefined) return null;
    const isNow = card?.at?.stage === stage;
    return { ...there, ms: there.ms + (isNow ? this._board.passed() : 0), isNow };
  }
}
