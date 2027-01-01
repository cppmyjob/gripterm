import type { Desk } from '../desk/desk';
import { isUnder } from '../desk/groups';
import { everybody, withChange } from '../desk/leaving';
import type { Terminal } from '../terminal/terminal';
import { type Board, type ClosedCard, NO_BOARD, type Spot, type Standing, findSpot } from './board';
import { isSameName } from './workflow';

export const boardOf = ({ board = NO_BOARD }: Pick<Desk, 'board'>): Board => board;
export const withBoard = (desk: Desk, difference: Partial<Board>): Desk => ({ ...desk, board: { ...boardOf(desk), ...difference } });

/** The files say this now. */
export function withLanes(desk: Desk, lanes: Board['lanes']): Desk {
  const before = boardOf(desk).lanes;
  return lanes === before || lanes.length + before.length === 0 ? desk : withBoard(desk, { lanes });
}

const NOWHERE: Standing = { at: null };
const numberOf = ({ address }: Pick<Terminal, 'address'>): number => address.number;

/** The terminal with this number, as long as it is in the list. */
export const terminalWith = (desk: Desk, number: number): Terminal | undefined => desk.terminals.find((one) => numberOf(one) === number);
export const closedWith = (desk: Desk, number: number): ClosedCard | undefined => boardOf(desk).closed.find((one) => numberOf(one) === number);

/** Whoever has a place on the board: a terminal in the list, or the card of a closed one. */
export interface OnBoard {
  readonly name: string;
  readonly stands: Standing;
  /** Null for a terminal in the list. */
  readonly closed: ClosedCard | null;
}
export function onBoard(desk: Desk, number: number): OnBoard | null {
  const terminal = terminalWith(desk, number);
  if (terminal !== undefined) return { name: terminal.name, stands: terminal.stands ?? NOWHERE, closed: null };
  const closed = closedWith(desk, number);
  return closed === undefined ? null : { name: closed.name, stands: closed.stands, closed };
}

/** One that is leaving hears of it as well as its card: it may come back. */
export function withStanding(desk: Desk, number: number, stands: Standing): Desk {
  const known = withChange(desk, { machine: desk.machine.id, number }, { stands });
  return closedWith(desk, number) === undefined ? known : withBoard(known, { closed: boardOf(desk).closed.map((one) => (numberOf(one) === number ? { ...one, stands } : one)) });
}

/** The person has put it there, or takes back what they have done. Where its own agent had moved it from is no matter any more. */
export function withTheirPlace(desk: Desk, number: number, stands: Standing): Desk {
  const after = withStanding(desk, number, stands);
  const { address, movedFrom = null } = terminalWith(after, number) ?? {};
  return address === undefined || movedFrom === null ? after : withChange(after, address, { movedFrom: null });
}

/** All those who stand below this one, also when one of them or the card itself is leaving: it may come back. */
function partsOf(desk: Desk, number: number): readonly Terminal[] {
  const [all, listed] = [everybody(desk), terminalWith(desk, number)];
  const main = listed ?? (closedWith(desk, number) === undefined ? undefined : all.find((one) => numberOf(one) === number));
  const group = main?.group ?? null;
  return main === undefined || group === null || (main === listed && isUnder(desk.terminals, main)) ? [] : all.filter((one) => one !== main && one.group === group);
}
/** The card of this one goes after those, as soon as it can. */
export const leadersOf = (desk: Desk, number: number): readonly number[] => partsOf(desk, number).filter(({ stands }) => stands?.leads === true).map(numberOf);
/** These have said where they work after somebody has put the card where it is, or not any more. */
export function withLeaders(desk: Desk, numbers: readonly number[], leads: boolean): Desk {
  return numbers.reduce((now, number) => {
    const { address, stands } = everybody(now).find((one) => numberOf(one) === number) ?? {};
    return address === undefined || stands?.leads === undefined || stands.leads === leads ? now : withChange(now, address, { stands: { ...stands, leads } });
  }, desk);
}
/** Somebody has said where its card stands. None of those below it has said anything since, so it goes after none of them any more. */
export const withLastWord = (desk: Desk, number: number): Desk => withLeaders(desk, leadersOf(desk, number), false);

export const withoutClosed = (desk: Desk, number: number): Desk => withBoard(desk, { closed: boardOf(desk).closed.filter((one) => numberOf(one) !== number) });

/** The same place, whatever else is known about it. */
export function isSameSpot({ at: one }: Pick<Standing, 'at'>, { at: other }: Pick<Standing, 'at'>): boolean {
  const isSame = (what: keyof Spot): boolean => isSameName(one?.[what] ?? '', other?.[what] ?? '');
  return isSame('workflow') && isSame('stage');
}

/** Somebody has put it there themselves. What its agent has asked for or may do it has said of the stage before. */
export function asTheirs(stands: Standing, at: Spot | null): Standing {
  const { awaits, passedAt, wish, mayGo } = stands;
  const isThere = isSameSpot(stands, { at });
  return { at, ...(awaits === undefined ? {} : { awaits }), ...(passedAt === undefined ? {} : { passedAt }), ...(isThere && wish !== undefined ? { wish } : {}), ...(isThere && mayGo !== undefined ? { mayGo } : {}) };
}

/** What its agent has asked for, and what it may do, is a matter of the conversation and of the terminal where that was said. */
export function withoutWish(stands: Standing): Standing {
  const { wish, mayGo, ...rest } = stands;
  return wish === undefined && mayGo === undefined ? stands : rest;
}

/** Nobody wants to tell its agent the words of the stage. The very same desk when nothing was offered. */
export function withoutOffer(desk: Desk, number: number): Desk {
  const { offers, ...stands } = onBoard(desk, number)?.stands ?? NOWHERE;
  return offers === undefined ? desk : withStanding(desk, number, stands);
}

/** The person has said something to its agent: what was offered for that is said in another way, what it has asked for they know, and they have seen where it has gone. */
export function withWordTo(desk: Desk, number: number): Desk {
  const { stands = NOWHERE, movedFrom = null, address } = terminalWith(desk, number) ?? { address: { machine: '', number } };
  const { offers, wish, ...rest } = stands;
  const seen = movedFrom === null ? desk : withChange(desk, address, { movedFrom: null });
  if (offers === undefined && (wish === undefined || wish.isKnown === true)) return seen;
  return withStanding(seen, number, { ...rest, ...(wish === undefined ? {} : { wish: { ...wish, isKnown: true } }) });
}

/** And the same ones are waited for there, whatever was said since. */
export function isSameStanding(one: Standing, other: Standing): boolean {
  const [mine, theirs] = [one.awaits ?? [], other.awaits ?? []];
  return isSameSpot(one, other) && mine.length === theirs.length && mine.every(({ who }, place) => isSameName(who, theirs[place]?.who ?? ''));
}

/** Everybody on the board as the person has put them, and behind them the others in the order they were opened. */
export function inOrder(desk: Desk): readonly number[] {
  const { closed, order } = boardOf(desk);
  const all = [...desk.terminals, ...closed].map(numberOf).toSorted((one, other) => one - other);
  return [...order.filter((number) => all.includes(number)), ...all.filter((number) => !order.includes(number))];
}

/** It stands before the first of these who is there, or at the end. */
export function withPlaceBefore(desk: Desk, number: number, others: readonly number[]): Desk {
  const before = inOrder(desk);
  if (!before.includes(number)) return desk;
  const rest = before.filter((one) => one !== number);
  const next = others.find((one) => rest.includes(one));
  const order = rest.toSpliced(next === undefined ? rest.length : rest.indexOf(next), 0, number);
  return order.every((one, place) => one === before[place]) ? desk : withBoard(desk, { order });
}
/** Those who stand behind it, the nearest one first. */
export function behind(desk: Desk, number: number): readonly number[] {
  const all = inOrder(desk);
  return all.slice(all.indexOf(number) + 1);
}

/** The work is done there, and the person waits for nobody: nobody has to come back to it. A stage that is gone from the file says nothing of that. */
export function isDoneAt(desk: Desk, { at, awaits = [] }: Standing): boolean {
  return awaits.length === 0 && (at === null || findSpot(boardOf(desk).lanes, at)?.isLast === true);
}

/** It is no part of another one, or the person has said themselves where it stands, and somebody has said something there: then there is something to go on with. */
function leavesCard(desk: Desk, terminal: Terminal): boolean {
  const { stands = NOWHERE, isSilent = false } = terminal;
  return !isDoneAt(desk, stands) && !isSilent && stands.isLent === undefined && !isUnder(desk.terminals, terminal);
}

const asClosed = ({ address, name, written, agent, folder, conversation, works, note, stands = NOWHERE }: Terminal, closedAt: number): ClosedCard => ({ address, name, written, agent, folder, conversation, works, note, stands: withoutWish(stands), closedAt });

/** One that is leaving goes on for a moment, and its card is to know what becomes known in that: the rest of the number of its conversation, or its name. */
export function withLatest(desk: Desk, terminal: Terminal): Desk {
  const card = closedWith(desk, numberOf(terminal));
  if (card === undefined) return desk;
  const { closedAt, stands } = card;
  return withBoard(desk, { closed: boardOf(desk).closed.map((one) => (one === card ? { ...asClosed(terminal, closedAt), stands } : one)) });
}

/** Those whose terminals have gone from the list leave a card, and whoever is back in it needs none. */
export function withCards(before: Desk, after: Desk, now: number): Desk {
  const isIn = (terminals: readonly Terminal[], one: Terminal): boolean => terminals.some((other) => numberOf(other) === numberOf(one));
  const gone = before.terminals.filter((one) => !isIn(after.terminals, one) && leavesCard(before, one));
  const left = gone.length === 0 ? after : withBoard(after, { closed: [...boardOf(after).closed, ...gone.map((one) => asClosed(one, now))] });
  return after.terminals.filter((one) => !isIn(before.terminals, one) && closedWith(left, numberOf(one)) !== undefined).reduce((desk, one) => withoutClosed(desk, numberOf(one)), left);
}
