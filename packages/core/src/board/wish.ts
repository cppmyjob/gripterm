import type { Found, Standing } from './board';
import { isSameSpot, withoutWish } from './cards';
import { namedByAgent } from './turn';

/** The agent of a card has asked to go just there. */
export const isAskedFor = ({ at, wish }: Standing, found: Pick<Found, 'at'> | null): boolean => at !== null && wish !== undefined && found !== null && isSameSpot({ at: { ...at, stage: wish.stage } }, found);
/** So with that it may. Whom it would wait for there is waited for, unless the person wants to have the turn themselves. */
export const asAllowed = (stands: Standing, { wish }: Standing, who: string | null | undefined, now: number): Standing => ({ ...(who === null ? stands : namedByAgent(stands, wish?.waitsFor ?? null, now)), mayGo: true });

/** A step has let it go on, and its agent has heard so since. That nobody can take back. */
export const hasHeard = (before: Standing, after: Standing, now: Standing): boolean => before.mayGo !== true && after.mayGo === true && now.mayGo !== true;

/** As it was before a step that is taken back. Who has had the last word since then has it still. What its agent has asked for or has heard since then is as it is now, as long as the card stays where that was. */
export function asBefore(before: Standing, after: Standing, now: Standing): Standing {
  const was = before.leads === undefined || now.leads === undefined || now.leads === after.leads ? before : { ...before, leads: now.leads };
  if (!isSameSpot(before, after)) return was;
  const { wish, mayGo } = { wish: now.wish === after.wish ? before.wish : now.wish, mayGo: now.mayGo === after.mayGo ? before.mayGo : now.mayGo };
  return { ...withoutWish(was), ...(wish === undefined ? {} : { wish }), ...(mayGo === undefined ? {} : { mayGo }) };
}
