import type { Desk } from '../desk/desk';
import { isUnder } from '../desk/groups';
import { everybody, withChange } from '../desk/leaving';
import { type Standing, type Step, type Went, findSpot } from './board';
import { asLine, boardOf, closedWith, isOfALine, isSameStanding, standsNowhere, terminalWith, withBoard, withTheirPlace, withoutWish } from './cards';
import { hasLeft } from './trail';
import { asBefore, hasHeard } from './wish';

/** Where everybody stands, closed or not, by the number of the terminal. One that is leaving knows more than its card does. */
export const standings = (desk: Desk): ReadonlyMap<number, Standing> => new Map([...boardOf(desk).closed, ...everybody(desk)].map(({ address, stands = { at: null } }) => [address.number, stands]));

const isGone = (desk: Desk, { at }: Standing): boolean => at !== null && findSpot(boardOf(desk).lanes, at) === null;
/** It stood like this on that desk, and stands otherwise since a step. */
export const wentFrom = (desk: Desk, number: number, before: Standing, after: Standing): Went => ({ number, before, after, ...(isGone(desk, before) ? { wasGone: true } : {}), ...(closedWith(desk, number) === undefined ? {} : { wasClosed: true }) });

/** Of a step that is only just taken: who goes with it is known when everything has been done. */
export const NOT_KNOWN: readonly Went[] = [];
/** Everybody who stands otherwise because of the step that has only just been taken: also those who have gone after that card at once, and those who have lost the last word with it. */
export function withWent(before: Desk, after: Desk): Desk {
  const { steps } = boardOf(after);
  const step = steps.at(-1);
  if (step?.went !== NOT_KNOWN) return after;
  const are = standings(after);
  const all = [...standings(before)].flatMap(([number, was]) => { const now = are.get(number); return now === undefined ? [] : [wentFrom(before, number, was, now)]; });
  const isOwn = ({ number }: Went): boolean => step.kind === 'card' && number === step.own.number;
  const went = all.filter((one) => one.before !== one.after && !isOwn(one));
  return withBoard(after, { steps: [...steps.slice(0, -1), step.kind === 'card' ? { ...step, own: all.find(isOwn) ?? step.own, went } : { ...step, went }] });
}

/** The same step, when `now` says of each of those who stand otherwise since it what is known by now. */
export function withEach(step: Step, now: (one: Went) => Went): Step {
  const went = step.went.map(now);
  return step.kind === 'card' ? { ...step, own: now(step.own), went } : { ...step, went };
}

/** It goes on with another conversation. What was asked and allowed in the one before is no matter of that, and no step brings it back. */
export function withoutWishes(desk: Desk, number: number): Desk {
  const { address, stands, movedFrom = null } = terminalWith(desk, number) ?? {};
  if (address === undefined || stands === undefined) return desk;
  const { steps } = boardOf(desk);
  const after = withChange(desk, address, { stands: withoutWish(stands), ...(movedFrom === null ? {} : { movedFrom: withoutWish(movedFrom) }) });
  const unasked = (one: Went): Went => (one.number === number ? { ...one, before: withoutWish(one.before), after: withoutWish(one.after) } : one);
  return steps.length === 0 ? after : withBoard(after, { steps: steps.map((step) => withEach(step, unasked)) });
}

/** Nobody can go back who has moved since, has got a card of its own, or whose agent has heard that it may be there. Nobody goes to a stage that is gone, and no card of a closed terminal to where that would have left none. */
export type WhyNot = 'has-a-card' | 'has-heard' | 'has-moved' | 'is-done' | 'is-gone';

/** What it has on the board now. One that is leaving has nothing there: it is as it was when it comes back. */
function isNow(desk: Desk, number: number): 'a-card' | 'a-line' | null {
  const terminal = terminalWith(desk, number);
  if (terminal === undefined) return null;
  return isUnder(desk.terminals, terminal) ? 'a-line' : 'a-card';
}
/** As it is for one that has only a line by now: the card that it had for a while is no matter any more. */
const asItIs = (desk: Desk, one: Went): Went => (isNow(desk, one.number) === 'a-line' ? { ...one, before: asLine(one.before), after: asLine(one.after) } : one);

/** It is not where the step has left it. A line has no times that tell so, but whoever says at which stage it is says so with a spot of its own. */
const hasMoved = (desk: Desk, { number, after }: Went, now: Standing): boolean => !isSameStanding(now, after) || hasLeft(after, now) || (isNow(desk, number) === 'a-line' && now.at !== after.at);
/** It was a line in the card of another then. */
const hasACard = (desk: Desk, { number, after }: Went): boolean => after.at !== null && isOfALine(after) && isNow(desk, number) === 'a-card';
/** Closed there it would have left no card. */
const isDone = (desk: Desk, { number, before, wasClosed }: Went): boolean => wasClosed !== true && closedWith(desk, number) !== undefined && standsNowhere({ stands: before });

/** Why this one stays where it stands `now` when the step is taken back; null when it goes back. */
export function whyNotBack(desk: Desk, one: Went, now: Standing): WhyNot | null {
  const went = asItIs(desk, one);
  if (hasACard(desk, went)) return 'has-a-card';
  if (hasMoved(desk, went, now)) return 'has-moved';
  if (hasHeard(went.before, went.after, now)) return 'has-heard';
  if (isDone(desk, went)) return 'is-done';
  return went.wasGone !== true && isGone(desk, went.before) ? 'is-gone' : null;
}

/** It stands where it was before the step. What was said since then stays. */
export function withBack(desk: Desk, one: Went, now: Standing): Desk {
  const { number, before, after } = asItIs(desk, one);
  // It was only put before another one.
  return before === after ? desk : withTheirPlace(desk, number, asBefore(before, after, now));
}

/** Those of these who cannot go back. */
export function whoStays(desk: Desk, went: readonly Went[]): readonly Went[] {
  const are = standings(desk);
  return went.filter((one) => { const now = are.get(one.number); return now === undefined || whyNotBack(desk, one, now) !== null; });
}
/** All the others do. */
export function withAllBack(desk: Desk, went: readonly Went[]): Desk {
  const [are, stay] = [standings(desk), whoStays(desk, went)];
  return went.reduce((all, one) => { const now = are.get(one.number); return now === undefined || stay.includes(one) ? all : withBack(all, one, now); }, desk);
}
