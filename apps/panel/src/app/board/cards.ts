import { type Address, type Spot, groupOf, mainsOf } from '@gripterm/core';
import type { BoardLetter, CardView, LaneView, TerminalView } from '@gripterm/protocol';

/** Where a card stands, by the number of its terminal. */
export interface Stand {
  readonly number: number;
  /** Null in no workflow. */
  readonly at: Spot | null;
  /** It stands there only because its stage is gone from the file. */
  readonly isGone: boolean;
}

/** A terminal that stands in the list by itself, or first in its group; or what is left of one that was closed. */
export interface Card extends Stand {
  readonly address: Address;
  /** Null when it is closed. */
  readonly terminal: TerminalView | null;
  readonly closed: CardView['closed'];
  /** Its number in the list, by which the keys know it. */
  readonly place: number | null;
  /** Those that stand below it in the list. */
  readonly under: readonly TerminalView[];
}

/** Somebody puts a card somewhere: before the one with that number, at the end with null, or where it stands among the others when nothing is said. */
export interface Move {
  readonly number: number;
  readonly at: Spot | null;
  readonly before?: number | null | undefined;
}

const numberOf = ({ address }: { readonly address: Address }): number => address.number;

/** Everybody who has a card, in the order of the board. Whoever the board has not heard of yet stands behind the others: nobody from the list may be missing here. */
export function standsOf(terminals: readonly TerminalView[], letter: BoardLetter | null): readonly Stand[] {
  const [mains, live] = [new Set(mainsOf(terminals).map(numberOf)), new Set(terminals.map(numberOf))];
  const told = (letter?.cards ?? []).filter((card) => mains.has(numberOf(card)) || (card.closed !== null && !live.has(numberOf(card))));
  const known = new Set(told.map(numberOf));
  return [...told.map(({ address, at, isGone }) => ({ number: address.number, at, isGone })), ...[...mains].filter((number) => !known.has(number)).map((number) => ({ number, at: null, isGone: false }))];
}

/** The same with what is known about each now. */
export function cardsOf(stands: readonly Stand[], terminals: readonly TerminalView[], letter: BoardLetter | null): readonly Card[] {
  const mains = mainsOf(terminals);
  const told = new Map((letter?.cards ?? []).map((card) => [numberOf(card), card]));
  return stands.flatMap((stand): readonly Card[] => {
    const terminal = mains.find((one) => numberOf(one) === stand.number);
    if (terminal !== undefined) return [{ ...stand, address: terminal.address, terminal, closed: null, place: mains.indexOf(terminal) + 1, under: groupOf(terminals, terminal).slice(1) }];
    const card = told.get(stand.number);
    return card === undefined || card.closed === null ? [] : [{ ...stand, address: card.address, terminal: null, closed: card.closed, place: null, under: [] }];
  });
}

/** As it will be when the program has heard of this. */
export function withMove(stands: readonly Stand[], { number, at, before }: Move): readonly Stand[] {
  const one = stands.find((stand) => stand.number === number);
  if (one === undefined) return stands;
  const moved = { ...one, at, isGone: false };
  if (before === undefined || before === number) return stands.map((stand) => (stand === one ? moved : stand));
  const rest = stands.filter((stand) => stand !== one);
  const next = rest.findIndex((stand) => stand.number === before);
  return rest.toSpliced(next === -1 ? rest.length : next, 0, moved);
}

/** Those that are not in the order come after those that are. */
export function lanesIn(lanes: readonly LaneView[], order: readonly string[]): readonly LaneView[] {
  const known = order.flatMap((id) => lanes.filter((lane) => lane.id === id));
  return [...known, ...lanes.filter((lane) => !known.includes(lane))];
}

/** The name of a card, whether its terminal is there or not. */
export const nameOf = ({ terminal, closed }: Pick<Card, 'closed' | 'terminal'>): string => terminal?.name ?? closed?.name ?? '';
export const isAt = ({ at }: Stand, lane: string, stage: string): boolean => at?.workflow === lane && at.stage === stage;
