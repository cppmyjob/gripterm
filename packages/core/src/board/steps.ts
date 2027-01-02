import type { Command } from '../command/command';
import type { Desk } from '../desk/desk';
import { bringBack } from '../desk/open';
import { type Outcome, done } from '../desk/outcome';
import type { ClosedCard, Done, Lane, Standing, Step, Told } from './board';
import { behind, boardOf, closedWith, onBoard, terminalWith, withBoard, withPlaceBefore, withTheirPlace } from './cards';
import { isSameLane, laneWith, titleOf, withLane, withNames, withOffAgain, withoutLane } from './lanes';
import { NOT_KNOWN, type WhyNot, standings, wentFrom, whoStays, whyNotBack, withAllBack, withBack } from './went';

/** Nobody remembers more of what they have done. */
const MOST = 20;

const withStep = (desk: Desk, step: Step): Desk => withBoard(desk, { steps: [...boardOf(desk).steps, step].slice(-MOST) });

/** The person has put this card where `stands` says, or has taken it off there. The very same desk when nothing is different. */
export function withCardStep(before: Desk, after: Desk, number: number, stands: Standing): Desk {
  const was = onBoard(before, number);
  if (was === null || before === after) return after;
  return withStep(after, { kind: 'card', name: was.name, own: wentFrom(before, number, was.stands, stands), closed: was.closed, below: behind(before, number), went: NOT_KNOWN });
}
/** And that has come of what they have said to an agent. */
export const asTold = (desk: Desk, told: Told): Desk => withBoard(desk, { steps: boardOf(desk).steps.map((step, place, all) => (place === all.length - 1 && step.kind === 'card' ? { ...step, told } : step)) });

/** They have put this on the board for later, where nothing was or where it has lain as it was `before`. */
export const withPutDown = (desk: Desk, before: ClosedCard | null, after: ClosedCard): Desk => withStep(desk, { kind: 'put-down', before, after, went: [] });
/** They have taken this out of the list of what is done. */
export const withDropStep = (desk: Desk, entry: Done): Desk => withStep(desk, { kind: 'drop-done', entry, went: [] });
/** What the person has done with the card of this one the last is no step any more: they have taken that back in another way. */
export const withoutStepOf = (desk: Desk, number: number): Desk => { const { steps } = boardOf(desk); const last = steps.findLastIndex((step) => step.kind === 'card' && step.own.number === number); return last === -1 ? desk : withBoard(desk, { steps: steps.toSpliced(last, 1) }); };

/** They have changed a workflow, have brought one more, or have taken one off. */
export const withWorkflowStep = (desk: Desk, step: Omit<Extract<Step, { kind: 'workflow' }>, 'kind' | 'went'>): Desk => withStep(desk, { kind: 'workflow', ...step, went: NOT_KNOWN });

const CLOSES: ReadonlySet<Command['deed']['kind']> = new Set(['close', 'close-finished', 'let-go']);

/** What they can still take back. Whoever is back already, or goes on in another terminal, is no step any more. */
function stepsOf(desk: Desk): readonly Step[] {
  const { steps } = boardOf(desk);
  const open = steps.filter((step) => step.kind !== 'closing' || !step.numbers.some((number) => terminalWith(desk, number) !== undefined));
  return open.length === steps.length ? steps : open;
}
/** What the person has closed they can have back from the board too, as long as anybody can. */
export function withClosings(before: Desk, after: Desk, { by, deed }: Command): Desk {
  const gone = before.terminals.filter(({ address }) => terminalWith(after, address.number) === undefined);
  const [first] = gone;
  if (first !== undefined && by.kind === 'person' && CLOSES.has(deed.kind)) return withStep(after, { kind: 'closing', numbers: gone.map(({ address }) => address.number), name: first.name, went: NOT_KNOWN });
  const steps = stepsOf(after);
  return steps === boardOf(after).steps ? after : withBoard(after, { steps });
}

const WHY_NOT: Readonly<Record<WhyNot, (name: string) => string>> = {
  'has-a-card': (name) => `"${name}" has a card of its own by now, so it stays where it is.`,
  'has-heard': (name) => `The agent of "${name}" knows already that it may go on, so that stays as it is.`,
  'has-moved': (name) => `"${name}" has moved since, so it stays where it is.`,
  'is-done': (name) => `"${name}" is closed, so its card stays where it is.`,
  'is-gone': (name) => `The stage where "${name}" was is not there any more, so it stays where it is.`,
};
/** Why that cannot be taken back any more; null when it can. */
function whyStays(desk: Desk, { name, own, closed }: Extract<Step, { kind: 'card' }>, now: Standing | null): string | null {
  if (now === null) return closed === null ? `"${name}" is closed for good, so that stays as it is.` : null;
  const why = whyNotBack(desk, own, now);
  return why === null ? null : WHY_NOT[why](name);
}

/** The card is where it was, and it is there again when it had gone. So is everybody who stood otherwise because of that. */
function takeBack(desk: Desk, step: Extract<Step, { kind: 'card' }>): Outcome {
  const { own, own: { number, before }, closed, below, went } = step;
  const now = onBoard(desk, number) === null ? null : standings(desk).get(number) ?? null;
  const why = whyStays(desk, step, now);
  if (why !== null) return { ...done(desk), but: why };
  const there = now === null && closed !== null ? withBoard(desk, { closed: [...boardOf(desk).closed, closed] }) : desk;
  const back = now === null ? withTheirPlace(there, number, before) : withBack(there, own, now);
  return done(withAllBack(withPlaceBefore(back, number, below), went));
}

function openAgain(desk: Desk, { numbers, name, went }: Extract<Step, { kind: 'closing' }>): Outcome {
  const left = (desk.leaving ?? []).find(({ terminal, isOver }) => numbers.includes(terminal.address.number) && isOver !== true);
  if (left !== undefined) return bringBack(withAllBack(desk, went), left.terminal.address);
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
  const there = withLane(desk, id, before);
  // Who of them has moved since stays there, and the one it waits for has the old name again.
  const stay = whoStays(there, went).map(({ number }) => number);
  return done(withOffAgain(withNames(withAllBack(there, went), { id, before: after, after: before }, stay), off));
}

/** The last step is taken back. What cannot be had back is said, and with that this step is done: the next press takes the one before it. */
export function undo(desk: Desk): Outcome {
  const steps = stepsOf(desk);
  const last = steps.at(-1);
  if (last === undefined) return done(desk);
  const before = withBoard(desk, { steps: steps.slice(0, -1) });
  switch (last.kind) {
    case 'card': return takeBack(before, last);
    case 'workflow': return asItWas(before, last);
    case 'closing': return openAgain(before, last);
    case 'drop-done': return done(withBoard(before, { done: [...boardOf(before).done, last.entry] }));
    case 'put-down': return done(withBoard(before, { closed: boardOf(before).closed.flatMap((one) => { const isIt = one.address.number === last.after.address.number; return isIt ? last.before ?? [] : one; }) }));
  }
}
