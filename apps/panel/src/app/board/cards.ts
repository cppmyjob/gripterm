import { type Address, type Spot, groupOf, isSameName, mainsOf, needsThePerson } from '@gripterm/core';
import type { AwaitedView, BoardLetter, CardView, LaneView, TerminalView, WishView } from '@gripterm/protocol';

/** Where a card stands, by the number of its terminal. */
export interface Stand {
  readonly number: number;
  /** Null in no workflow. */
  readonly at: Spot | null;
  /** It stands there only because its stage is gone from the file. */
  readonly isGone: boolean;
  /** Whom the person waits for there. It stands in the column of the first of them. */
  readonly awaits: readonly AwaitedView[];
  /** The words of its stage are offered for its agent. Left out when they are not. */
  readonly offers?: true;
  /** Its agent asks to go on. Left out when it does not. */
  readonly wish?: WishView;
  /** Its agent has put it there the last. Left out when that is not so. */
  readonly moved?: NonNullable<CardView['moved']>;
  /** Those below it. They wait as the cards do while the mouse is on its way: a line that comes or goes makes all others move. Left out when there are none. */
  readonly parts?: readonly Below[];
}
/** One that stands below another, and at which stage of which work it works; null when it has come to an end with that, or when nobody knows. */
interface Below {
  readonly number: number;
  readonly at: Spot | null;
}

/** A terminal that stands in the list by itself, or first in its group; or what is left of one that was closed; or a piece of work for later. */
export interface Card extends Stand {
  readonly address: Address;
  /** Null when it is closed, or when nobody has opened it yet. */
  readonly terminal: TerminalView | null;
  readonly closed: CardView['closed'];
  /** Its number in the list, by which the keys know it. */
  readonly place: number | null;
  /** Those that stand below it in the list, and have their line in the card. */
  readonly under: readonly TerminalView[];
  /** And those who work at another stage than the card stands at: their line stands there. */
  readonly apart: readonly Part[];
}

/** One that stands below another, and at which stage of that work it works. */
export interface Part {
  readonly terminal: TerminalView;
  readonly stage: string;
}

/** Somebody puts a card somewhere: before the one with that number, at the end with null, or where it stands among the others when nothing is said. */
export interface Move {
  readonly number: number;
  readonly at: Spot | null;
  readonly before?: number | null | undefined;
  /** To the column of this one: null is that of the person, and it stays in its own when nothing is said. */
  readonly who?: string | null | undefined;
}

const numberOf = ({ address }: { readonly address: Address }): number => address.number;

/** Those below each card, by its number. One that has nothing to do has its line where the person has put that, and in the card when they have not. */
function partsIn(terminals: readonly TerminalView[], letter: BoardLetter | null): ReadonlyMap<number, readonly Below[]> {
  const told = new Map((letter?.cards ?? []).map((card) => [numberOf(card), card]));
  return new Map(mainsOf(terminals).map((main) => [numberOf(main), groupOf(terminals, main).slice(1).map((one) => {
    const [number, { at = null, isSaid = false } = {}] = [numberOf(one), told.get(numberOf(one))];
    return { number, at: one.isAtWork === true || isSaid ? at : null };
  })]));
}

/** Everybody who has a card, in the order of the board. Whoever the board has not heard of yet stands behind the others: nobody from the list may be missing here. */
export function standsOf(terminals: readonly TerminalView[], letter: BoardLetter | null): readonly Stand[] {
  const [mains, live, below] = [new Set(mainsOf(terminals).map(numberOf)), new Set(terminals.map(numberOf)), partsIn(terminals, letter)];
  const parts = (number: number): Pick<Stand, 'parts'> => { const all = below.get(number) ?? []; return all.length === 0 ? {} : { parts: all }; };
  const told = (letter?.cards ?? []).filter((card) => mains.has(numberOf(card)) || (card.closed !== null && !live.has(numberOf(card))));
  const known = new Set(told.map(numberOf));
  return [...told.map(({ address, at, isGone, awaits, offers, wish, moved }) => ({ number: address.number, at, isGone, awaits, ...parts(address.number), ...(offers ? { offers } : {}), ...(wish === undefined ? {} : { wish }), ...(moved === undefined ? {} : { moved }) })), ...[...mains].filter((number) => !known.has(number)).map((number) => ({ number, at: null, isGone: false, awaits: [], ...parts(number) }))];
}

/** At which other stage of the same work this one works. */
const stageApart = ({ at }: Stand, own: Spot | null): string | null => (own === null || own.workflow !== at?.workflow || own.stage === at.stage ? null : own.stage);

/** The same with what is known about each now. Whoever has come below one meanwhile waits like a new card. */
export function cardsOf(stands: readonly Stand[], terminals: readonly TerminalView[], letter: BoardLetter | null): readonly Card[] {
  const mains = mainsOf(terminals);
  const told = new Map((letter?.cards ?? []).map((card) => [numberOf(card), card]));
  return stands.flatMap((stand): readonly Card[] => {
    const terminal = mains.find((one) => numberOf(one) === stand.number);
    if (terminal !== undefined) {
      const all = groupOf(terminals, terminal).slice(1).flatMap((one) => { const part = stand.parts?.find(({ number }) => number === numberOf(one)); return part === undefined ? [] : [{ terminal: one, stage: stageApart(stand, part.at) }]; });
      return [{ ...stand, address: terminal.address, terminal, closed: null, place: mains.indexOf(terminal) + 1, under: all.filter(({ stage }) => stage === null).map((one) => one.terminal), apart: all.flatMap(({ terminal: one, stage }) => (stage === null ? [] : [{ terminal: one, stage }])) }];
    }
    const card = told.get(stand.number);
    return card === undefined || card.closed === null ? [] : [{ ...stand, address: card.address, terminal: null, closed: card.closed, place: null, under: [], apart: [] }];
  });
}

/** From the one who had it first to this one, as the program will have it. */
function handedTo(awaits: readonly AwaitedView[], who: string): readonly AwaitedView[] {
  const isIt = (one: AwaitedView): boolean => isSameName(one.who, who);
  const [first, ...others] = awaits;
  return first !== undefined && isIt(first) ? awaits : [awaits.find(isIt) ?? { who, forMs: 0 }, ...others.filter((one) => !isIt(one))];
}

/** What is offered and asked at one stage is no matter of another one: what that offers only the program says. */
const onlyThere = ({ offers, wish }: Stand): Partial<Stand> => ({ ...(offers === undefined ? {} : { offers }), ...(wish === undefined ? {} : { wish }) });

/** As it will be when the program has heard of this. */
export function withMove(stands: readonly Stand[], { number, at, before, who }: Move): readonly Stand[] {
  const one = stands.find((stand) => stand.number === number);
  if (one === undefined) return stands;
  const awaits = typeof who === 'string' ? handedTo(one.awaits, who) : who === null ? [] : one.awaits;
  const moved = { number, at, isGone: false, awaits, ...(one.parts === undefined ? {} : { parts: one.parts }), ...(at !== null && isAt(one, at.workflow, at.stage) ? onlyThere(one) : {}) };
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

/** Nobody has begun with it yet: it is a piece of work without a terminal. */
export const isForLater = ({ closed }: Pick<Card, 'closed'>): boolean => closed?.begins !== undefined;
/** What is left of a closed terminal belongs to the stage where that was closed. */
export const isOnlyClosed = (card: Pick<Card, 'closed'>): boolean => card.closed !== null && !isForLater(card);
/** The name of a card, whether its terminal is there or not. */
export const nameOf = ({ terminal, closed }: Pick<Card, 'closed' | 'terminal'>): string => terminal?.name ?? closed?.name ?? '';
/** Its terminal, and all those below it, wherever their lines stand. */
export const allOf = ({ terminal, under, apart }: Pick<Card, 'apart' | 'terminal' | 'under'>): readonly TerminalView[] => [...(terminal === null ? [] : [terminal]), ...under, ...apart.map((one) => one.terminal)];
/** It needs the person, or one of those below it does. */
export const callsOf = (card: Pick<Card, 'apart' | 'terminal' | 'under'>): boolean => allOf(card).some((one) => needsThePerson(one));
export const isAt = ({ at }: Pick<Stand, 'at'>, lane: string, stage: string): boolean => at?.workflow === lane && at.stage === stage;
