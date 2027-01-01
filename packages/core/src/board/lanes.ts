import type { Desk } from '../desk/desk';
import { everybody } from '../desk/leaving';
import type { Lane, Off, Standing, Went } from './board';
import { asTheirs, behind, boardOf, isSameStanding, withBoard, withPlaceBefore, withTheirPlace } from './cards';
import { hasLeft } from './trail';
import { asBefore, hasHeard } from './wish';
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

/** Where everybody stands, closed or not, by the number of the terminal. */
const standings = (desk: Desk): ReadonlyMap<number, Standing> => new Map([...boardOf(desk).closed, ...everybody(desk)].map(({ address, stands = { at: null } }) => [address.number, stands]));
const isThere = (id: string) => ({ at }: Standing): boolean => at !== null && isSameName(at.workflow, id);

/** All cards of this workflow go to where `after` says. Whoever stands there as before has not gone. */
export function withAllThere(desk: Desk, id: string, after: (stands: Standing) => Standing): { readonly desk: Desk; readonly went: readonly Went[] } {
  const went = [...standings(desk)].filter(([, stands]) => isThere(id)(stands)).map(([number, stands]): Went => ({ number, before: stands, after: after(stands) })).filter((one) => one.before !== one.after);
  return { desk: went.reduce((all, one) => withTheirPlace(all, one.number, one.after), desk), went };
}

/** They go back to where they were. Whoever has been moved since stays, and so does one whose agent has heard that it may be there. */
export function withAllBack(desk: Desk, went: readonly Went[]): Desk {
  const now = standings(desk);
  return went.reduce((all, { number, before, after }) => { const stands = now.get(number); return stands !== undefined && isSameStanding(stands, after) && !hasLeft(after, stands) && !hasHeard(before, after, stands) ? withTheirPlace(all, number, asBefore(before, after, stands)) : all; }, desk);
}

/** The workflow is taken off the board. Its terminals are in no workflow then, as if somebody had carried them there, and what is left of closed ones goes with it. */
export function withoutLane(desk: Desk, id: string): { readonly desk: Desk; readonly went: readonly Went[]; readonly off: readonly Off[] } {
  const { closed } = boardOf(desk);
  const off = closed.filter(({ stands }) => isThere(id)(stands)).map((card) => ({ card, below: behind(desk, card.address.number) }));
  const left = withAllThere(withBoard(desk, { closed: closed.filter(({ stands }) => !isThere(id)(stands)) }), id, (stands) => asTheirs(stands, null));
  return { desk: withLane(left.desk, id, null), went: left.went, off };
}

/** Those that went with it are there again, each in its place. One whose terminal has come back meanwhile has its card. */
export function withOffAgain(desk: Desk, off: readonly Off[]): Desk {
  const numbers = new Set([...boardOf(desk).closed, ...desk.terminals].map(({ address }) => address.number));
  const back = off.filter(({ card }) => !numbers.has(card.address.number));
  const there = back.length === 0 ? desk : withBoard(desk, { closed: [...boardOf(desk).closed, ...back.map(({ card }) => card)] });
  // From the last one to the first: each finds the next one there.
  return back.toSorted((one, other) => one.below.length - other.below.length).reduce((all, { card, below }) => withPlaceBefore(all, card.address.number, below), there);
}
