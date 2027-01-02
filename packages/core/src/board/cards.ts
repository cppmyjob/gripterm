import type { Desk } from '../desk/desk';
import { isUnder } from '../desk/groups';
import { everybody, findLeaving, withChange } from '../desk/leaving';
import type { Terminal } from '../terminal/terminal';
import { type Board, type ClosedCard, NO_BOARD, type Spot, type Standing, findSpot } from './board';
import { saidOf } from './words';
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

/** What its agent has asked for, and what it may do, is a matter of the conversation and of the terminal where that was said. */
export function withoutWish(stands: Standing): Standing {
  const { wish, mayGo, ...rest } = stands;
  return wish === undefined && mayGo === undefined ? stands : rest;
}
/** The card of a closed one knows nothing of what its agent has asked for. But as long as that may come back it still asks, when it stands there as before. */
function asksStill({ wish, mayGo }: Standing, stands: Standing): Standing {
  return { ...(wish === undefined ? {} : { wish }), ...(mayGo === undefined ? {} : { mayGo }), ...stands };
}
/** One that is leaving hears of it as well as its card: it may come back. */
export function withStanding(desk: Desk, number: number, stands: Standing): Desk {
  const address = { machine: desk.machine.id, number };
  if (closedWith(desk, number) === undefined) return withChange(desk, address, { stands });
  const { stands: was = NOWHERE } = findLeaving(desk, address)?.terminal ?? {};
  const known = withChange(desk, address, { stands: isSameSpot(was, stands) ? asksStill(was, stands) : stands });
  return withBoard(known, { closed: boardOf(desk).closed.map((one) => (numberOf(one) === number ? { ...one, stands: withoutWish(stands) } : one)) });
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
/** Somebody has said where its card stands. None of those it has opened has said anything since, so it goes after none of them any more. */
export function withLastWord(desk: Desk, number: number): Desk {
  const isOfThis = ({ origin }: Terminal): boolean => origin?.by === 'agent' && origin.number === number;
  return partsOf(desk, number).reduce((now, one) => (isOfThis(one) && one.stands?.leads === true ? withChange(now, one.address, { stands: { ...one.stands, leads: false } }) : now), desk);
}

export const withoutClosed = (desk: Desk, number: number): Desk => withBoard(desk, { closed: boardOf(desk).closed.filter((one) => numberOf(one) !== number) });

/** The same place, whatever else is known about it. */
export function isSameSpot({ at: one }: Pick<Standing, 'at'>, { at: other }: Pick<Standing, 'at'>): boolean {
  const isSame = (what: keyof Spot): boolean => isSameName(one?.[what] ?? '', other?.[what] ?? '');
  return isSame('workflow') && isSame('stage');
}

/** A line in the card of another stands at most at a stage that somebody has said. Everything else is known only of a card. */
export const isOfALine = ({ at, leads, own, isLent, awaits }: Standing): boolean => own === undefined && isLent === undefined && awaits === undefined && (at === null) === (leads === undefined);
/** Who has said where it works itself. Nothing when nobody has. */
export const whoSaid = ({ leads, isSaid }: Standing): Pick<Standing, 'isSaid' | 'leads'> => (leads === undefined ? {} : { leads, ...(isSaid === undefined ? {} : { isSaid }) });
/** So its line stands where it works itself, whatever becomes of the card it has as long as the one above it is gone. */
export const asLine = (stands: Standing): Standing => { const { at, own = at, leads } = stands; if (isOfALine(stands)) return stands; return leads === undefined || own === null ? { at: null } : { at: own, ...whoSaid(stands) }; };
/** Where it works itself below another one, when somebody has said so: also while it has the card of that one. */
export const ofItsOwn = (stands: Standing): Pick<Standing, 'isSaid' | 'leads' | 'own'> => { const { at, own = at ?? undefined, leads } = stands; return leads === undefined || own === undefined ? {} : { own, ...whoSaid(stands) }; };
export function withoutItsOwn(stands: Standing): Standing {
  const { own, leads, isSaid, ...rest } = stands;
  return own === undefined && leads === undefined && isSaid === undefined ? stands : rest;
}
/** Somebody has put it there themselves. What its agent has asked for or may do it has said of the stage before. */
export function asTheirs(stands: Standing, at: Spot | null): Standing {
  const { awaits, passedAt, wish, mayGo } = stands;
  const isThere = isSameSpot(stands, { at });
  return { at, ...ofItsOwn(stands), ...(awaits === undefined ? {} : { awaits }), ...(passedAt === undefined ? {} : { passedAt }), ...(isThere && wish !== undefined ? { wish } : {}), ...(isThere && mayGo !== undefined ? { mayGo } : {}) };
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

/** Nobody has put it anywhere, and nobody is waited for there. */
export const standsNowhere = ({ stands }: Pick<Terminal, 'stands'>): boolean => stands === undefined || (stands.at === null && stands.awaits === undefined);

/** It is no part of another one, or the person has said themselves where it stands, and somebody has said something there: then there is something to go on with. What was on the board before its terminal stays there. */
function leavesCard(desk: Desk, terminal: Terminal): boolean {
  const { stands, isSilent = false, wasTask = false } = terminal;
  return stands?.isLent === undefined && !isUnder(desk.terminals, terminal) && (wasTask || (!standsNowhere(terminal) && !isSilent));
}

/** Its agent has not taken what it was to begin with, and nobody else has that. So it lies there for later again. What its stage has for it is said anew then, and nobody has worked on it. */
function asTask(desk: Desk, { wasTask, firstWords = null, name, stands = NOWHERE }: Terminal): Partial<ClosedCard> {
  if (wasTask !== true || firstWords === null) return {};
  const say = findSpot(boardOf(desk).lanes, stands.at)?.stage.say ?? '';
  return { conversation: null, stands: asTheirs(stands, stands.at), later: firstWords === saidOf(say, name) ? {} : { words: firstWords } };
}
function asClosed(desk: Desk, terminal: Terminal, closedAt: number): ClosedCard {
  const { address, name, written, agent, folder, conversation, works, note, stands = NOWHERE } = terminal;
  return { address, name, written, agent, folder, conversation, works, note, stands: withoutWish(stands), closedAt, ...asTask(desk, terminal) };
}

/** One that is leaving goes on for a moment, and its card is to know what becomes known in that: the rest of the number of its conversation, or its name. */
export function withLatest(desk: Desk, terminal: Terminal): Desk {
  const card = closedWith(desk, numberOf(terminal));
  if (card === undefined) return desk;
  const { closedAt, stands, lastAt } = card;
  return withBoard(desk, { closed: boardOf(desk).closed.map((one) => (one === card ? { ...asClosed(desk, terminal, closedAt), stands, ...(lastAt === undefined ? {} : { lastAt }) } : one)) });
}

/** Whatever the person does with the card of a closed one, this is the time it was done. */
export function withTouched(before: Desk, after: Desk, now: number): Desk {
  const isTouched = (card: ClosedCard): boolean => { const was = closedWith(before, numberOf(card)); return was !== undefined && was !== card && !isSameStanding(was.stands, card.stands); };
  const { closed } = boardOf(after);
  return closed.some(isTouched) ? withBoard(after, { closed: closed.map((card) => (isTouched(card) ? { ...card, lastAt: now } : card)) }) : after;
}

/** Those whose terminals have gone from the list leave a card, and whoever is back in it needs none. */
export function withCards(before: Desk, after: Desk, now: number): Desk {
  const isIn = (terminals: readonly Terminal[], one: Terminal): boolean => terminals.some((other) => numberOf(other) === numberOf(one));
  const gone = before.terminals.filter((one) => !isIn(after.terminals, one) && leavesCard(before, one));
  const left = gone.length === 0 ? after : withBoard(after, { closed: [...boardOf(after).closed, ...gone.map((one) => asClosed(before, one, now))] });
  return after.terminals.filter((one) => !isIn(before.terminals, one) && closedWith(left, numberOf(one)) !== undefined).reduce((desk, one) => withoutClosed(desk, numberOf(one)), left);
}
