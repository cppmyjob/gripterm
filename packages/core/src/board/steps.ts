import type { Command } from '../command/command';
import type { Desk } from '../desk/desk';
import { groupOf, isUnder } from '../desk/groups';
import { bringBack } from '../desk/open';
import { type Outcome, done } from '../desk/outcome';
import type { Lane, Standing, Step, Went } from './board';
import { type OnBoard, behind, boardOf, closedWith, isDoneAt, isSameSpot, isSameStanding, leadersOf, onBoard, terminalWith, withBoard, withLeaders, withPlaceBefore, withTheirPlace } from './cards';
import { backBelow } from './heirs';
import { isSameLane, laneWith, titleOf, withAllBack, withLane, withOffAgain, withoutLane } from './lanes';
import { hasLeft } from './trail';
import { asBefore, hasHeard } from './wish';

/** Nobody remembers more of what they have done. */
const MOST = 20;

const withStep = (desk: Desk, step: Step): Desk => withBoard(desk, { steps: [...boardOf(desk).steps, step].slice(-MOST) });

/** The person has put this card where `stands` says, or has taken it off there. The very same desk when nothing is different. */
export function withCardStep(before: Desk, after: Desk, number: number, stands: Standing): Desk {
  const was = onBoard(before, number);
  if (was === null || before === after) return after;
  const left = new Set(leadersOf(after, number));
  const led = leadersOf(before, number).filter((one) => !left.has(one));
  return withStep(after, { kind: 'card', number, name: was.name, before: { stands: was.stands, closed: was.closed, below: behind(before, number), ...(led.length === 0 ? {} : { led }) }, after: stands });
}

/** The step that has only just been taken is known better now. The very same desk when there is none that `before` does not have. */
function withBetter(before: Desk, after: Desk, better: (step: Step) => Step): Desk {
  const { steps } = boardOf(after);
  const last = steps.at(-1);
  if (last === undefined || boardOf(before).steps.includes(last)) return after;
  const known = better(last);
  return known === last ? after : withBoard(after, { steps: [...steps.slice(0, -1), known] });
}

/** The person has said where one works that stands below another, and its card has gone there at once. Both come back together. */
export function withFollowed(before: Desk, after: Desk): Desk {
  return withBetter(before, after, (step) => {
    const part = step.kind === 'card' ? terminalWith(after, step.number) : undefined;
    const main = part === undefined ? undefined : groupOf(after.terminals, part)[0];
    if (step.kind !== 'card' || main === undefined || main === part) return step;
    const { address: { number }, stands } = main;
    const was = terminalWith(before, number)?.stands;
    return stands === undefined || was === undefined || isSameSpot(was, stands) ? step : { ...step, followed: { number, before: was, after: stands } };
  });
}

/** How long it was where when the step was over. So it is seen whether somebody has moved it since, and has brought it back. */
export function withTimes(before: Desk, after: Desk): Desk {
  const now = (number: number, stands: Standing): Standing => { const { trail } = onBoard(after, number)?.stands ?? {}; return trail === undefined || stands.trail !== undefined ? stands : { ...stands, trail }; };
  const went = (one: Went): Went => ({ ...one, after: now(one.number, one.after) });
  return withBetter(before, after, (step) => {
    if (step.kind === 'closing') return step;
    return step.kind === 'card' ? { ...step, after: now(step.number, step.after), ...(step.followed === undefined ? {} : { followed: went(step.followed) }) } : { ...step, went: step.went.map(went) };
  });
}

/** They have changed a workflow, have brought one more, or have taken one off. */
export function withWorkflowStep(desk: Desk, step: Omit<Extract<Step, { kind: 'workflow' }>, 'kind'>): Desk {
  return isSameLane(step.before, step.after) && step.went.length === 0 ? desk : withStep(desk, { kind: 'workflow', ...step });
}

const CLOSES: ReadonlySet<Command['deed']['kind']> = new Set(['close', 'close-finished', 'let-go']);

/** What the person has closed they can have back from the board too, as long as anybody can. Whoever is back already is no step any more. */
export function withClosings(before: Desk, after: Desk, { by, deed }: Command): Desk {
  const isThere = (desk: Desk, number: number): boolean => desk.terminals.some(({ address }) => address.number === number);
  const gone = before.terminals.filter(({ address }) => !isThere(after, address.number));
  const [first] = gone;
  if (first !== undefined && by.kind === 'person' && CLOSES.has(deed.kind)) return withStep(after, { kind: 'closing', numbers: gone.map(({ address }) => address.number), name: first.name });
  const { steps } = boardOf(after);
  const open = steps.filter((step) => step.kind !== 'closing' || !step.numbers.some((number) => isThere(after, number)));
  return open.length === steps.length ? after : withBoard(after, { steps: open });
}

/** Why that cannot be taken back any more; null when it can. */
function whyStays(desk: Desk, now: OnBoard | null, { name, before: { closed, stands }, after }: Extract<Step, { kind: 'card' }>): string | null {
  if (now === null) return closed === null ? `"${name}" is closed for good, so that stays as it is.` : null;
  if (!isSameStanding(now.stands, after) || hasLeft(after, now.stands)) return `"${name}" has moved since, so it stays where it is.`;
  if (hasHeard(stands, after, now.stands)) return `The agent of "${name}" knows already that it may go on, so that stays as it is.`;
  // It was in the list then, and closed there it would have left no card.
  return now.closed !== null && closed === null && isDoneAt(desk, stands) ? `"${name}" is closed, so its card stays where it is.` : null;
}

/** The card is where it was, and it is there again when it had gone. */
function takeBack(desk: Desk, step: Extract<Step, { kind: 'card' }>): Outcome {
  const { number, before: { closed, stands, below, led = [] }, after, followed } = step;
  const now = onBoard(desk, number);
  const why = whyStays(desk, now, step);
  if (why !== null) return { ...done(desk), but: why };
  const there = now === null && closed !== null ? withBoard(desk, { closed: [...boardOf(desk).closed, closed] }) : desk;
  const was = now === null ? stands : asBefore(stands, after, now.stands);
  const live = terminalWith(desk, number);
  // It had a card only as long as the one above it was gone.
  const isLine = was.isLent === true && live !== undefined && isUnder(desk.terminals, live);
  const back = withPlaceBefore(withTheirPlace(there, number, isLine ? backBelow(was) : was), number, below);
  return done(withAllBack(withLeaders(back, led, true), followed === undefined ? [] : [followed]));
}

function openAgain(desk: Desk, { numbers, name }: Extract<Step, { kind: 'closing' }>): Outcome {
  const left = (desk.leaving ?? []).find(({ terminal, isOver }) => numbers.includes(terminal.address.number) && isOver !== true);
  if (left !== undefined) return bringBack(desk, left.terminal.address);
  const isCard = numbers.some((number) => closedWith(desk, number) !== undefined);
  return { ...done(desk), but: `"${name}" is closed for good. ${isCard ? 'Press its card to go on with the same conversation.' : 'Its conversation is among those of "New terminal".'}` };
}

/** What somebody else has done with the file since. */
function whatIsNow(now: Lane | null, after: Lane | null): string {
  if (after === null) return 'is there again';
  return now?.wrong === null ? 'was changed since' : 'cannot be read now';
}

/** The file may be another one by now, by the hand of somebody else. Then nobody writes over that. */
function asItWas(desk: Desk, { id, before, after, went, off }: Extract<Step, { kind: 'workflow' }>): Outcome {
  const now = laneWith(desk, id) ?? null;
  if (!isSameLane(now, after)) return { ...done(desk), but: `The file of "${titleOf(id, after, before)}" ${whatIsNow(now, after)}, so that stays as it is.` };
  if (before === null) return done(withoutLane(desk, id).desk);
  return done(withOffAgain(withAllBack(withLane(desk, id, before), went), off));
}

/** The last step is taken back. What cannot be had back is said, and with that this step is done: the next press takes the one before it. */
export function undo(desk: Desk): Outcome {
  const { steps } = boardOf(desk);
  const last = steps.at(-1);
  if (last === undefined) return done(desk);
  const before = withBoard(desk, { steps: steps.slice(0, -1) });
  switch (last.kind) {
    case 'card': return takeBack(before, last);
    case 'workflow': return asItWas(before, last);
    case 'closing': return openAgain(before, last);
  }
}
