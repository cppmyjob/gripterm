import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { mainsOf } from '../desk/groups';
import { mayStart } from '../desk/open';
import { type Outcome, done, refused } from '../desk/outcome';
import type { Lane, Spot, Standing } from './board';
import { asTheirs, boardOf, isSameSpot } from './cards';
import { type WorkflowChange, edited } from './edit';
import { idFor, isSameLane, laneWith, withAllThere, withLane, withoutLane } from './lanes';
import { withWorkflowStep } from './steps';
import { calledInTrail, isInTrail } from './trail';
import { asAllowed, isAskedFor } from './wish';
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

/** At the stage where the cards go of one that is taken away. What its agent was allowed it was for the one before. When it has asked to go just there it may. */
function atAnother(stands: Standing, at: Spot, now: number): Standing {
  if (isAskedFor(stands, { at })) return asAllowed(asTheirs(stands, at), stands, undefined, now);
  const { mayGo, trail, ...rest } = stands;
  return mayGo === undefined && trail === undefined ? { ...stands, at } : { ...rest, at };
}

/** Somebody who takes part is called otherwise now: where they are waited for or were, and where an agent would wait for them. */
function renamed(stands: Standing, was: string, called: string): Standing {
  const { awaits = [], wish, trail } = stands;
  const isIt = (who: string): boolean => isSameName(who, was);
  const other = {
    ...(awaits.some(({ who }) => isIt(who)) ? { awaits: awaits.map((one) => (isIt(one.who) ? { ...one, who: called } : one)) } : {}),
    ...(wish?.waitsFor !== undefined && isIt(wish.waitsFor) ? { wish: { ...wish, waitsFor: called } } : {}),
    ...(trail !== undefined && isInTrail(trail, was) ? { trail: calledInTrail(trail, was, called) } : {}),
  };
  return Object.keys(other).length === 0 ? stands : { ...stands, ...other };
}

/** Whoever stands at the stage that goes stands at that one now, and so does the line of one that has a card only for a while. */
function afterDrop(stands: Standing, { stage, to }: Extract<WorkflowChange, { what: 'drop-stage' }>, now: number): Standing {
  if (to === null) return stands;
  const { at } = stands;
  const there = at !== null && isSameName(at.stage, stage) ? atAnother(stands, { ...at, stage: to }, now) : stands;
  const { own } = there;
  return own !== undefined && isSameName(own.stage, stage) ? { ...there, own: { ...own, stage: to } } : there;
}
/** Where a card of this workflow stands after the change, and whom it waits for: as they are `called` now. The very same when that is as before. */
function after(stands: Standing, change: WorkflowChange, { called, now }: { readonly called: string; readonly now: number }): Standing {
  if (change.what === 'rename-person') return renamed(stands, change.who, called);
  return change.what === 'drop-stage' ? afterDrop(stands, change, now) : stands;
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
  const called = 'who' in change ? next.workflow.people[found.workflow.people.findIndex((one) => isSameName(one, change.who))] ?? '' : '';
  const moved = withAllThere(desk, id, (stands) => after(stands, change, { called, now }));
  return done(withWorkflowStep(withLane(moved, id, lane), { id, before: found.lane, after: lane, off: [] }));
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
