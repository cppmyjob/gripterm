import type { Found, Standing } from './board';
import { isSameSpot, withoutWish } from './cards';
import { namedByAgent } from './turn';
import { isSameName } from './workflow';

/** The agent of a card has asked to go just there. */
export const isAskedFor = ({ at, wish }: Standing, found: Pick<Found, 'at'> | null): boolean => at !== null && wish !== undefined && found !== null && isSameSpot({ at: { ...at, stage: wish.stage } }, found);
/** So with that it may. Whom it would wait for there is waited for, unless the person wants to have the turn themselves. */
export const asAllowed = (stands: Standing, { wish }: Standing, who: string | null | undefined, now: number): Standing => ({ ...(who === null ? stands : namedByAgent(stands, wish?.waitsFor ?? null, now)), mayGo: true });

/** A step has let it go on, and its agent has heard so since. That nobody can take back. */
export const hasHeard = (before: Standing, after: Standing, now: Standing): boolean => before.mayGo !== true && after.mayGo === true && now.mayGo !== true;

/** Its agent was told to wait for an answer to that, so it still asks when its card goes back. At the very stage where it wants to go it may. In another workflow nobody can say so. */
function stillAsking(was: Standing, { at, wish }: Standing): Standing {
  if (was.at === null || at === null || wish === undefined || !isSameName(was.at.workflow, at.workflow)) return was;
  // What it had asked for before the step is no matter any more.
  const { trail, ...rest } = withoutWish(was);
  const there = isSameName(was.at.stage, wish.stage) ? asAllowed(rest, { at, wish }, undefined, wish.since) : { ...rest, wish };
  return trail === undefined ? there : { ...there, trail };
}
/** The card has not gone anywhere with that step, so its agent has asked and heard everything where it is. */
function onTheSpot(was: Standing, after: Standing, now: Standing): Standing {
  const { wish, mayGo } = { wish: now.wish === after.wish ? was.wish : now.wish, mayGo: now.mayGo === after.mayGo ? was.mayGo : now.mayGo };
  return { ...withoutWish(was), ...(wish === undefined ? {} : { wish }), ...(mayGo === undefined ? {} : { mayGo }) };
}
/** As it was before a step that is taken back. Who has had the last word since then has it still. What its agent has asked for or has heard since then is as it is now. */
export function asBefore(before: Standing, after: Standing, now: Standing): Standing {
  const was = before.leads === undefined || now.leads === undefined || now.leads === after.leads ? before : { ...before, leads: now.leads };
  if (isSameSpot(before, after)) return onTheSpot(was, after, now);
  // That the person knows of it by now makes no other one of it.
  return now.wish?.since === after.wish?.since ? was : stillAsking(was, now);
}
