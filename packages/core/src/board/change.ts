import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { mayStart } from '../desk/open';
import { type Outcome, done, refused } from '../desk/outcome';
import type { Lane, Standing } from './board';
import { boardOf, onBoard } from './cards';
import { type WorkflowChange, edited } from './edit';
import { idFor, laneWith, withAllThere, withLane, withoutLane } from './lanes';
import { withWorkflowStep } from './steps';
import { type Workflow, isSameName, workflowIn } from './workflow';

const NOT_FROM_THERE = 'Only a person at this computer can change a workflow.';
const NOT_HERE = 'This workflow is not here any more.';
/** For one that nobody has given a name. */
const NAMELESS = 'My workflow';

/** The lane with what its file says, or why nobody can change that now. */
function readable(desk: Desk, id: string): { readonly lane: Lane; readonly workflow: Workflow } | { readonly refused: string } {
  const lane = laneWith(desk, id);
  if (lane === undefined) return { refused: NOT_HERE };
  return lane.workflow === null || lane.wrong !== null ? { refused: 'Its file cannot be read now. Mend that first.' } : { lane, workflow: lane.workflow };
}

/** Where a card of this workflow stands after the change, and whom it waits for: as they are `called` now. The very same when that is as before. */
function after(stands: Standing, change: WorkflowChange, called: string): Standing {
  const { at, awaits = [] } = stands;
  if (change.what === 'drop-stage' && at !== null && change.to !== null && isSameName(at.stage, change.stage)) return { ...stands, at: { ...at, stage: change.to } };
  if (change.what !== 'rename-person' || !awaits.some(({ who }) => isSameName(who, change.who))) return stands;
  return { ...stands, awaits: awaits.map((one) => (isSameName(one.who, change.who) ? { ...one, who: called } : one)) };
}

/** Nobody on the board is left at a stage that is not there any more. */
function leavesSomebody(desk: Desk, id: string, change: WorkflowChange): boolean {
  if (change.what !== 'drop-stage' || (change.to !== null && change.to !== change.stage)) return false;
  return withAllThere(desk, id, (stands) => (isSameName(stands.at?.stage ?? '', change.stage) ? { at: null } : stands)).went.some(({ number }) => onBoard(desk, number) !== null);
}

/** Only a person at this computer changes what lies on its disk. */
export function changeWorkflow(desk: Desk, by: Author, { workflow: id, change }: Pick<Extract<Deed, { kind: 'change-workflow' }>, 'change' | 'workflow'>): Outcome {
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  const found = readable(desk, id);
  if ('refused' in found) return refused(found.refused);
  if (leavesSomebody(desk, id, change)) return refused('Terminals stand at this stage. Say first where they go.');
  const now = edited(found.workflow, change);
  if ('refused' in now) return refused(now.refused);
  const lane = { ...found.lane, workflow: now.workflow };
  const called = 'who' in change ? now.workflow.people[found.workflow.people.findIndex((one) => isSameName(one, change.who))] ?? '' : '';
  const { desk: moved, went } = withAllThere(desk, id, (stands) => after(stands, change, called));
  return done(withWorkflowStep(withLane(moved, id, lane), { id, before: found.lane, after: lane, went, off: [] }));
}

/** One more stands on the board from now on. */
export function addWorkflow(desk: Desk, by: Author, text: string): Outcome {
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  const read = workflowIn(text, NAMELESS);
  if ('wrong' in read) return refused(read.wrong.why);
  const id = idFor(read.workflow.name, boardOf(desk));
  const lane: Lane = { id, workflow: read.workflow, wrong: null };
  return done(withWorkflowStep(withLane(desk, id, lane), { id, before: null, after: lane, went: [], off: [] }));
}

/** Also one whose file nobody can read. No terminal is closed with that. */
export function takeWorkflowOff(desk: Desk, by: Author, id: string): Outcome {
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  const lane = laneWith(desk, id);
  if (lane === undefined) return refused(NOT_HERE);
  const { desk: left, went, off } = withoutLane(desk, id);
  return done(withWorkflowStep(left, { id, before: lane, after: null, went, off }));
}
