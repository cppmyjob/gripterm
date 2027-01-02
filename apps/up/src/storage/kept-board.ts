import { type Address, type Awaited, type Board, type ClosedCard, type Desk, NO_BOARD, type Spot, type Standing, type Stays, type Terminal, type Waited, type Trail, type Wish, type Written, boardOf } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import { type KeptWorks, isWorks, isWritten, worksAgain } from './kept-parts';

const { record, text, count, word, yesOrNo, listOf, orNull, orMissing } = shape;

export interface KeptCard {
  readonly number: number;
  readonly name: string;
  readonly written?: Written | null | undefined;
  readonly agent: string;
  readonly folder: string;
  readonly conversation: string | null;
  readonly works?: KeptWorks | undefined;
  readonly note?: string | undefined;
  readonly stands: Standing;
  readonly closedAt: number;
  readonly lastAt?: number | undefined;
}

/** What the list of terminals says beside them. Left out when there is nothing, and by every program before 0.1.10. */
interface KeptBoard {
  readonly closed?: readonly KeptCard[];
  /** The cards by the numbers of their terminals, as the person has put them. */
  readonly order?: readonly number[];
}

const isTrue = (value: unknown): value is true => value === true;
const waited = orMissing(listOf(record<Waited>({ who: text, ms: count })));
const isTrail = record<Trail>({
  since: count, backAt: orMissing(count), waited, last: orMissing(record<NonNullable<Trail['last']>>({ stage: text, since: count, until: count, waited })),
  past: orMissing(listOf(record<Stays>({ stage: text, ms: count, times: count, waited }))),
});
const isStanding = record<Omit<Standing, 'offers' | 'own'>>({
  at: orNull(record<Spot>({ workflow: text, stage: text })), awaits: orMissing(listOf(record<Awaited>({ who: text, since: count, by: orMissing(word('agent')) }))), passedAt: orMissing(count), isLent: orMissing(isTrue), leads: orMissing(yesOrNo), isSaid: orMissing(isTrue),
  wish: orMissing(record<Wish>({ stage: text, since: count, waitsFor: orMissing(text), isKnown: orMissing(isTrue) })), mayGo: orMissing(isTrue), trail: orMissing(isTrail),
});
export const isCard = record<KeptCard>({ number: count, name: text, written: orMissing(orNull(isWritten)), agent: text, folder: text, conversation: orNull(text), works: orMissing(isWorks), note: orMissing(text), stands: isStanding, closedAt: count, lastAt: orMissing(count) });

/** All but what is only offered, and but the line of one that has the card of another: that one cannot come back any more when the window is gone. */
function standsAsKept(stands: Standing): Standing {
  const { offers, own, leads, isSaid, ...kept } = stands;
  if (offers === undefined && own === undefined) return stands;
  return own === undefined && leads !== undefined ? { ...kept, leads, ...(isSaid === undefined ? {} : { isSaid }) } : kept;
}
export const cardAsKept = ({ address, name, written, agent, folder, conversation, works, note = null, stands, closedAt, lastAt }: ClosedCard): KeptCard => ({ number: address.number, name, written, agent, folder, conversation: conversation?.id ?? null, works, ...(note === null ? {} : { note }), stands: standsAsKept(stands), closedAt, ...(lastAt === undefined ? {} : { lastAt }) });

/** What nobody has begun yet lies in a file of its own: a program before 0.1.11 would take it for a closed terminal. */
export function boardAsKept(desk: Desk): KeptBoard {
  const { closed: all, order } = boardOf(desk);
  const closed = all.filter(({ later }) => later === undefined);
  return { ...(closed.length === 0 ? {} : { closed: closed.map(cardAsKept) }), ...(order.length === 0 ? {} : { order }) };
}
/** Where a terminal stands, and that nobody has said a word there. */
export const placeAsKept = ({ stands, isSilent = false, wasTask }: Terminal): object => ({ ...(stands === undefined || (stands.at === null && stands.awaits === undefined) ? {} : { stands: standsAsKept(stands) }), ...(isSilent ? { silent: true } : {}), ...(wasTask === true ? { task: true } : {}) });

export function cardAgain({ number, conversation, works, ...rest }: KeptCard, at: (number: number) => Address): ClosedCard {
  return { ...rest, address: at(number), conversation: conversation === null ? null : { id: conversation }, works: works === undefined ? undefined : worksAgain(works) };
}

interface PlacesAgain {
  /** By the number of the terminal. */
  readonly of: (number: number) => Partial<Terminal>;
  readonly board: Board;
  /** Something was there that nobody can read. The rest of the list is not worse for it. */
  readonly isBroken: boolean;
}

/** What nobody has written is nothing, and what nobody can read is nothing either, but it is said. */
function readAll<Thing>(value: unknown, isOne: shape.Check<Thing>): { readonly all: readonly Thing[]; readonly isBroken: boolean } {
  if (value === undefined) return { all: [], isBroken: false };
  const list: readonly unknown[] = Array.isArray(value) ? value : [];
  const all = list.filter(isOne);
  return { all, isBroken: !Array.isArray(value) || all.length < list.length };
}

/** Reads the board out of a list of terminals, piece by piece: what is wrong with it costs that piece and not the list. */
export function placesAgain(kept: { readonly terminals: readonly { readonly number: number }[]; readonly closed?: unknown; readonly order?: unknown }, at: (number: number) => Address): PlacesAgain {
  const terminals = new Map(kept.terminals.map((one: { readonly number: number; readonly stands?: unknown; readonly silent?: unknown; readonly task?: unknown }) => [one.number, one]));
  const [closed, order] = [readAll(kept.closed, isCard), readAll(kept.order, count)];
  const isWrong = (stands: unknown): boolean => stands !== undefined && !isStanding(stands);
  return {
    of: (number) => {
      const { stands, silent, task } = terminals.get(number) ?? {};
      return { ...(isStanding(stands) ? { stands } : {}), ...(silent === true ? { isSilent: true } : {}), ...(task === true ? { wasTask: true } : {}) };
    },
    board: { ...NO_BOARD, closed: closed.all.map((one) => cardAgain(one, at)), order: order.all },
    isBroken: closed.isBroken || order.isBroken || [...terminals.values()].some(({ stands }) => isWrong(stands)),
  };
}
