import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { mainsOf } from '../desk/groups';
import { mayStart } from '../desk/open';
import { type Outcome, done, refused } from '../desk/outcome';
import type { Lane, Spot, Standing } from './board';
import { asTheirs, boardOf, isSameSpot } from './cards';
import { type WorkflowChange, edited } from './edit';
import { idFor, isSameLane, laneWith, withAll, withLane, withNames, withoutLane } from './lanes';
import { withWorkflowStep } from './steps';
import { asAllowed, isAskedFor } from './wish';
import { type Workflow, workflowIn } from './workflow';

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

/** At the stage where the cards go of one that is taken away. What its agent was allowed it was for the one before. When it has asked to go just there it may. */
function atAnother(stands: Standing, at: Spot, now: number): Standing {
  if (isAskedFor(stands, { at })) return asAllowed(asTheirs(stands, at), stands, undefined, now);
  const { mayGo, trail, ...rest } = stands;
  return mayGo === undefined && trail === undefined ? { ...stands, at } : { ...rest, at };
}

/** Whoever stands at the stage that goes stands at that one now, and so does the line of one that has a card only for a while. */
function withoutStage(desk: Desk, id: string, { stage, to }: Extract<WorkflowChange, { what: 'drop-stage' }>, now: number): Desk {
  if (to === null) return desk;
  const [gone, next] = [{ at: { workflow: id, stage } }, { workflow: id, stage: to }];
  return withAll(desk, (stands) => {
    const there = isSameSpot(stands, gone) ? atAnother(stands, next, now) : stands;
    return there.own !== undefined && isSameSpot({ at: there.own }, gone) ? { ...there, own: next } : there;
  });
}

/** No card is left at a stage that is not there any more. Whoever stands below another one has none: its line goes into the card of that. */
function leavesSomebody(desk: Desk, id: string, change: WorkflowChange): boolean {
  if (change.what !== 'drop-stage' || (change.to !== null && change.to !== change.stage)) return false;
  const isThere = ({ stands }: { readonly stands?: Standing | undefined }): boolean => isSameSpot({ at: { workflow: id, stage: change.stage } }, stands ?? { at: null });
  return [...mainsOf(desk.terminals), ...boardOf(desk).closed].some(isThere);
}

/** Only a person at this computer changes what lies on its disk. */
export function changeWorkflow(desk: Desk, by: Author, { workflow: id, change }: Pick<Extract<Deed, { kind: 'change-workflow' }>, 'change' | 'workflow'>, now: number): Outcome {
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  const found = readable(desk, id);
  if ('refused' in found) return refused(found.refused);
  if (leavesSomebody(desk, id, change)) return refused('Terminals stand at this stage. Say first where they go.');
  const next = edited(found.workflow, change);
  if ('refused' in next) return refused(next.refused);
  const lane = { ...found.lane, workflow: next.workflow };
  // The very name it has already, for example.
  if (isSameLane(found.lane, lane)) return done(desk);
  const there = change.what === 'drop-stage' ? withoutStage(desk, id, change, now) : withNames(desk, { id, before: found.lane, after: lane });
  return done(withWorkflowStep(withLane(there, id, lane), { id, before: found.lane, after: lane, off: [] }));
}

/** One more stands on the board from now on. */
export function addWorkflow(desk: Desk, by: Author, text: string): Outcome {
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  const read = workflowIn(text, NAMELESS);
  if ('wrong' in read) return refused(read.wrong.why);
  const id = idFor(read.workflow.name, boardOf(desk));
  const lane: Lane = { id, workflow: read.workflow, wrong: null };
  return done(withWorkflowStep(withLane(desk, id, lane), { id, before: null, after: lane, off: [] }));
}

/** Also one whose file nobody can read. No terminal is closed with that. */
export function takeWorkflowOff(desk: Desk, by: Author, id: string): Outcome {
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  const lane = laneWith(desk, id);
  if (lane === undefined) return refused(NOT_HERE);
  const { desk: left, off } = withoutLane(desk, id);
  return done(withWorkflowStep(left, { id, before: lane, after: null, off }));
}
