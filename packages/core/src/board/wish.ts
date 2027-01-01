import type { Desk } from '../desk/desk';
import { withChange } from '../desk/leaving';
import type { Found, Standing, Step } from './board';
import { boardOf, isSameSpot, terminalWith, withBoard, withoutWish } from './cards';
import { namedByAgent } from './turn';

/** The agent of a card has asked to go just there. */
export const isAskedFor = ({ at, wish }: Standing, found: Pick<Found, 'at'> | null): boolean => at !== null && wish !== undefined && found !== null && isSameSpot({ at: { ...at, stage: wish.stage } }, found);
/** So with that it may. Whom it would wait for there is waited for, unless the person wants to have the turn themselves. */
export const asAllowed = (stands: Standing, { wish }: Standing, who: string | null | undefined, now: number): Standing => ({ ...(who === null ? stands : namedByAgent(stands, wish?.waitsFor ?? null, now)), mayGo: true });

/** A step has let it go on, and its agent has heard so since. That nobody can take back. */
export const hasHeard = (before: Standing, after: Standing, now: Standing): boolean => before.mayGo !== true && after.mayGo === true && now.mayGo !== true;

/** As it was before a step that is taken back. What its agent has asked for or has heard since then is as it is now, as long as the card stays where that was. */
export function asBefore(before: Standing, after: Standing, now: Standing): Standing {
  if (!isSameSpot(before, after)) return before;
  const { wish, mayGo } = { wish: now.wish === after.wish ? before.wish : now.wish, mayGo: now.mayGo === after.mayGo ? before.mayGo : now.mayGo };
  return { ...withoutWish(before), ...(wish === undefined ? {} : { wish }), ...(mayGo === undefined ? {} : { mayGo }) };
}

/** No step brings back what the agent of this terminal has asked for. */
function unasked(step: Step, number: number): Step {
  if (step.kind === 'card' && step.number === number) return { ...step, before: { ...step.before, stands: withoutWish(step.before.stands) }, after: withoutWish(step.after) };
  return step.kind === 'workflow' ? { ...step, went: step.went.map((one) => (one.number === number ? { ...one, before: withoutWish(one.before), after: withoutWish(one.after) } : one)) } : step;
}

/** It goes on with another conversation. What was asked and allowed in the one before is no matter of that, and nothing brings it back. */
export function withoutWishes(desk: Desk, number: number): Desk {
  const { address, stands, movedFrom = null } = terminalWith(desk, number) ?? {};
  if (address === undefined || stands === undefined) return desk;
  const { steps } = boardOf(desk);
  const after = withChange(desk, address, { stands: withoutWish(stands), ...(movedFrom === null ? {} : { movedFrom: withoutWish(movedFrom) }) });
  return steps.length === 0 ? after : withBoard(after, { steps: steps.map((step) => unasked(step, number)) });
}
