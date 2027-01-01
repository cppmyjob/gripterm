import type { Command } from '../command/command';
import type { Desk } from '../desk/desk';
import { bringBack } from '../desk/open';
import { type Outcome, done } from '../desk/outcome';
import type { Lane, Standing, Step } from './board';
import { type OnBoard, behind, boardOf, closedWith, isDoneAt, isSameSpot, isSameStanding, onBoard, withBoard, withLastWord, withPlaceBefore, withTheirPlace } from './cards';
import { isSameLane, laneWith, titleOf, withAllBack, withLane, withOffAgain, withoutLane } from './lanes';
import { asBefore, hasHeard } from './wish';

/** Nobody remembers more of what they have done. */
const MOST = 20;

const withStep = (desk: Desk, step: Step): Desk => withBoard(desk, { steps: [...boardOf(desk).steps, step].slice(-MOST) });

/** The person has put this card where `stands` says, or has taken it off there. The very same desk when nothing is different. */
export function withCardStep(before: Desk, after: Desk, number: number, stands: Standing): Desk {
  const was = onBoard(before, number);
  return was === null || before === after ? after : withStep(after, { kind: 'card', number, name: was.name, before: { stands: was.stands, closed: was.closed, below: behind(before, number) }, after: stands });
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
  if (!isSameStanding(now.stands, after)) return `"${name}" has moved since, so it stays where it is.`;
  if (hasHeard(stands, after, now.stands)) return `The agent of "${name}" knows already that it may go on, so that stays as it is.`;
  // It was in the list then, and closed there it would have left no card.
  return now.closed !== null && closed === null && isDoneAt(desk, stands) ? `"${name}" is closed, so its card stays where it is.` : null;
}

/** The card is where it was, and it is there again when it had gone. */
function takeBack(desk: Desk, step: Extract<Step, { kind: 'card' }>): Outcome {
  const { number, before: { closed, stands, below }, after } = step;
  const now = onBoard(desk, number);
  const why = whyStays(desk, now, step);
  if (why !== null) return { ...done(desk), but: why };
  const said = now === null || isSameSpot(now.stands, stands) ? desk : withLastWord(desk, number);
  const there = now === null && closed !== null ? withBoard(desk, { closed: [...boardOf(desk).closed, closed] }) : said;
  return done(withPlaceBefore(withTheirPlace(there, number, now === null ? stands : asBefore(stands, after, now.stands)), number, below));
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
