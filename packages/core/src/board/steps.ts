import type { Command } from '../command/command';
import type { Desk } from '../desk/desk';
import { bringBack } from '../desk/open';
import { type Outcome, done } from '../desk/outcome';
import type { Standing, Step } from './board';
import { asFile } from './workflow';
import { type OnBoard, behind, boardOf, closedWith, isDoneAt, isSameStanding, onBoard, withBoard, withPlaceBefore, withStanding, withWorkflow } from './cards';

/** Nobody remembers more of what they have done. */
const MOST = 20;

const withStep = (desk: Desk, step: Step): Desk => withBoard(desk, { steps: [...boardOf(desk).steps, step].slice(-MOST) });

/** The person has put this card where `stands` says, or has taken it off there. The very same desk when nothing is different. */
export function withCardStep(before: Desk, after: Desk, number: number, stands: Standing): Desk {
  const was = onBoard(before, number);
  return was === null || before === after ? after : withStep(after, { kind: 'card', number, name: was.name, before: { stands: was.stands, closed: was.closed, below: behind(before, number) }, after: stands });
}

/** They have changed a workflow. */
export function withWorkflowStep(desk: Desk, step: Omit<Extract<Step, { kind: 'workflow' }>, 'kind'>): Desk {
  return asFile(step.before) === asFile(step.after) ? desk : withStep(desk, { kind: 'workflow', ...step });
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
  // It was in the list then, and closed there it would have left no card.
  return now.closed !== null && closed === null && isDoneAt(desk, stands) ? `"${name}" is closed, so its card stays where it is.` : null;
}

/** The card is where it was, and it is there again when it had gone. */
function takeBack(desk: Desk, step: Extract<Step, { kind: 'card' }>): Outcome {
  const { number, before: { closed, stands, below } } = step;
  const now = onBoard(desk, number);
  const why = whyStays(desk, now, step);
  if (why !== null) return { ...done(desk), but: why };
  const there = now === null && closed !== null ? withBoard(desk, { closed: [...boardOf(desk).closed, closed] }) : desk;
  return done(withPlaceBefore(withStanding(there, number, stands), number, below));
}

function openAgain(desk: Desk, { numbers, name }: Extract<Step, { kind: 'closing' }>): Outcome {
  const left = (desk.leaving ?? []).find(({ terminal, isOver }) => numbers.includes(terminal.address.number) && isOver !== true);
  if (left !== undefined) return bringBack(desk, left.terminal.address);
  const isCard = numbers.some((number) => closedWith(desk, number) !== undefined);
  return { ...done(desk), but: `"${name}" is closed for good. ${isCard ? 'Press its card to go on with the same conversation.' : 'Its conversation is among those of "New terminal".'}` };
}

/** The file may be another one by now, by the hand of somebody else. Then nobody writes over that. */
function asItWas(desk: Desk, { id, before, after }: Extract<Step, { kind: 'workflow' }>): Outcome {
  const lane = boardOf(desk).lanes.find((one) => one.id === id);
  const now = lane === undefined || lane.workflow === null || lane.wrong !== null ? null : asFile(lane.workflow);
  if (now === asFile(after)) return done(withWorkflow(desk, id, before));
  return { ...done(desk), but: `The file of "${after.name}" ${now === null ? 'cannot be read now' : 'was changed since'}, so that stays as it is.` };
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
