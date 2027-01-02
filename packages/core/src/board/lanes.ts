import type { Desk } from '../desk/desk';
import type { ClosedCard, Lane, Off, Standing, Step } from './board';
import { asTheirs, behind, boardOf, isOfALine, ofItsOwn, withBoard, withPlaceBefore, withTheirPlace, withoutItsOwn } from './cards';
import { calledInTrail, isInTrail } from './trail';
import { standings } from './went';
import { asFile, isSameName, plain } from './workflow';

export const laneWith = (desk: Desk, id: string): Lane | undefined => boardOf(desk).lanes.find((one) => one.id === id);
/** How one calls the workflow with that file, by the first of these that has a name for it. */
export const titleOf = (id: string, ...lanes: readonly (Lane | null)[]): string => lanes.map((lane) => lane?.workflow?.name).find((name) => name !== undefined) ?? id;

/** As the files lie there, by their names. */
export const inFolderOrder = (one: Pick<Lane, 'id'>, other: Pick<Lane, 'id'>): number => one.id.localeCompare(other.id, 'en');

/** The lane is this one from now on; with null it is gone. */
export function withLane(desk: Desk, id: string, lane: Lane | null): Desk {
  const others = boardOf(desk).lanes.filter((one) => one.id !== id);
  return withBoard(desk, { lanes: lane === null ? others : [...others, lane].toSorted(inFolderOrder) });
}

/** They say the same, and nobody can read them for the same reason. */
export function isSameLane(one: Lane | null, other: Lane | null): boolean {
  const said = (lane: Lane | null): unknown => (lane === null ? null : [lane.workflow === null ? null : asFile(lane.workflow), lane.wrong]);
  return JSON.stringify(said(one)) === JSON.stringify(said(other));
}

/** These mean a device to some systems, whatever stands behind them. */
const DEVICES = /^(?:aux|con|nul|prn|com\d|lpt\d)$/u;
/** Its file is called like the workflow, as far as that is a name for a file, and like no other one. */
export function idFor(name: string, { lanes }: { readonly lanes: readonly Lane[] }): string {
  const words = plain(name).replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, '-').replaceAll(/^-|-$/gu, '');
  const root = words === '' || DEVICES.test(words) ? `workflow${words === '' ? '' : `-${words}`}` : words;
  const isFree = (id: string): boolean => !lanes.some((lane) => isSameName(lane.id, id));
  for (let more = 1; ; more += 1) {
    const id = more === 1 ? root : `${root}-${more}`;
    if (isFree(id)) return id;
  }
}

const isThere = (id: string) => ({ at }: Standing): boolean => at !== null && isSameName(at.workflow, id);

/** Everybody stands from now on as `after` says. */
export function withAll(desk: Desk, after: (stands: Standing, number: number) => Standing): Desk {
  return [...standings(desk)].reduce((all, [number, stands]) => { const there = after(stands, number); return there === stands ? all : withTheirPlace(all, number, there); }, desk);
}

/** Somebody who takes part is called otherwise now: where they are waited for or were, and where an agent would wait for them. */
function renamed(stands: Standing, was: string, called: string): Standing {
  const { awaits = [], wish, trail } = stands;
  const isIt = (who: string): boolean => isSameName(who, was);
  const other = {
    ...(awaits.some(({ who }) => isIt(who)) ? { awaits: awaits.map((one) => (isIt(one.who) ? { ...one, who: called } : one)) } : {}),
    ...(wish?.waitsFor !== undefined && isIt(wish.waitsFor) ? { wish: { ...wish, waitsFor: called } } : {}),
    ...(trail !== undefined && isInTrail(trail, was) ? { trail: calledInTrail(trail, was, called) } : {}),
  };
  return Object.keys(other).length === 0 ? stands : { ...stands, ...other };
}
/** The old name and the new one of whoever is called otherwise on the second list. Null when that is nobody, and of several at once nobody knows who is who. */
function calledAnew(were: readonly string[], are: readonly string[]): readonly [string, string] | null {
  if (were.length !== are.length) return null;
  const [other, ...more] = were.flatMap((was, place) => { const now = are[place] ?? was; return now === was ? [] : [[was, now] as const]; });
  return other === undefined || more.length > 0 ? null : other;
}
const peopleOf = (lane: Lane | null): readonly string[] => lane?.workflow?.people ?? [];
/** When the lane calls somebody otherwise `after` than `before`, its cards do so too: all of them, or only these. */
export function withNames(desk: Desk, { id, before, after }: Pick<Extract<Step, { kind: 'workflow' }>, 'after' | 'before' | 'id'>, only: readonly number[] | null = null): Desk {
  const names = calledAnew(peopleOf(before), peopleOf(after));
  return names === null ? desk : withAll(desk, (stands, number) => (isThere(id)(stands) && only?.includes(number) !== false ? renamed(stands, ...names) : stands));
}

/** Nothing of this stands in that workflow any more: neither a card, nor the line that one has as soon as another one is back. */
function outOf(id: string, stands: Standing): Standing {
  if (isOfALine(stands)) return isThere(id)(stands) ? { at: null } : stands;
  const there = isThere(id)(stands) ? asTheirs(stands, null) : stands;
  return isThere(id)({ at: ofItsOwn(there).own ?? null }) ? withoutItsOwn(there) : there;
}
/** The workflow is taken off the board. Its terminals, and what nobody has begun yet, are in no workflow then, as if somebody had carried them there; and what is left of closed ones goes with it. */
export function withoutLane(desk: Desk, id: string): { readonly desk: Desk; readonly off: readonly Off[] } {
  const { closed } = boardOf(desk);
  const goes = ({ stands, later }: ClosedCard): boolean => later === undefined && isThere(id)(stands);
  const off = closed.filter(goes).map((card) => ({ card, below: behind(desk, card.address.number) }));
  const without = withBoard(desk, { closed: closed.filter((card) => !goes(card)) });
  return { desk: withLane(withAll(without, (stands) => outOf(id, stands)), id, null), off };
}

/** Those that went with it are there again, each in its place. One whose terminal has come back meanwhile has its card. */
export function withOffAgain(desk: Desk, off: readonly Off[]): Desk {
  const numbers = new Set([...boardOf(desk).closed, ...desk.terminals].map(({ address }) => address.number));
  const back = off.filter(({ card }) => !numbers.has(card.address.number));
  const there = back.length === 0 ? desk : withBoard(desk, { closed: [...boardOf(desk).closed, ...back.map(({ card }) => card)] });
  // From the last one to the first: each finds the next one there.
  return back.toSorted((one, other) => one.below.length - other.below.length).reduce((all, { card, below }) => withPlaceBefore(all, card.address.number, below), there);
}
