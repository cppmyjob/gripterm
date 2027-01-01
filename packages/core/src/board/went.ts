import type { Desk } from '../desk/desk';
import { isUnder } from '../desk/groups';
import { everybody, withChange } from '../desk/leaving';
import { type Standing, type Step, type Went, findSpot } from './board';
import { boardOf, isSameStanding, terminalWith, withBoard, withTheirPlace, withoutWish } from './cards';
import { backBelow } from './heirs';
import { hasLeft } from './trail';
import { asBefore, hasHeard } from './wish';

/** Where everybody stands, closed or not, by the number of the terminal. One that is leaving knows more than its card does. */
export const standings = (desk: Desk): ReadonlyMap<number, Standing> => new Map([...boardOf(desk).closed, ...everybody(desk)].map(({ address, stands = { at: null } }) => [address.number, stands]));

const isGone = (desk: Desk, { at }: Standing): boolean => at !== null && findSpot(boardOf(desk).lanes, at) === null;
/** It stood like this on that desk, and stands otherwise since a step. */
export const wentFrom = (desk: Desk, number: number, before: Standing, after: Standing): Went => ({ number, before, after, ...(isGone(desk, before) ? { wasGone: true } : {}) });

/** Of a step that is only just taken: who goes with it is known when everything has been done. */
export const NOT_KNOWN: readonly Went[] = [];
/** Everybody who stands otherwise because of the step that has only just been taken: also those who have gone after that card at once, and those who have lost the last word with it. */
export function withWent(before: Desk, after: Desk): Desk {
  const { steps } = boardOf(after);
  const step = steps.at(-1);
  if (step?.went !== NOT_KNOWN) return after;
  const are = standings(after);
  const all = [...standings(before)].flatMap(([number, was]) => { const now = are.get(number) ?? was; return now === was ? [] : [wentFrom(before, number, was, now)]; });
  const isOwn = ({ number }: Went): boolean => step.kind === 'card' && number === step.own.number;
  const went = all.filter((one) => !isOwn(one));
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

/** Nobody can go back who has moved since, has got a card of its own, or whose agent has heard that it may be there, and nobody to a stage that is gone. */
export type WhyNot = 'has-a-card' | 'has-heard' | 'has-moved' | 'is-gone';

/** A line has no times that tell it. But whoever says at which stage it is says so with a spot of its own. */
function wasSaidAgain(desk: Desk, { number, after }: Went, now: Standing): boolean {
  const terminal = terminalWith(desk, number);
  return terminal !== undefined && isUnder(desk.terminals, terminal) && now.at !== after.at;
}

/** Why this one stays where it stands `now` when the step is taken back; null when it goes back. */
export function whyNotBack(desk: Desk, one: Went, now: Standing): WhyNot | null {
  const { before, after, wasGone = false } = one;
  if (!isSameStanding(now, after) || hasLeft(after, now) || wasSaidAgain(desk, one, now)) return 'has-moved';
  if (now.isLent === true && after.isLent !== true) return 'has-a-card';
  if (hasHeard(before, after, now)) return 'has-heard';
  return !wasGone && isGone(desk, before) ? 'is-gone' : null;
}

/** It stands where it was before the step. What was said since then stays. */
export function withBack(desk: Desk, { number, before, after }: Went, now: Standing): Desk {
  const was = asBefore(before, after, now);
  const terminal = terminalWith(desk, number);
  // It had a card only as long as the one above it was gone.
  const isLine = was.isLent === true && terminal !== undefined && isUnder(desk.terminals, terminal);
  return withTheirPlace(desk, number, isLine ? backBelow(was) : was);
}

/** All of these go back who can. */
export function withAllBack(desk: Desk, went: readonly Went[]): Desk {
  const are = standings(desk);
  return went.reduce((all, one) => {
    const now = are.get(one.number);
    return now === undefined || whyNotBack(desk, one, now) !== null ? all : withBack(all, one, now);
  }, desk);
}
