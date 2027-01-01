import type { Deed } from '../command/command';
import { type Desk, change } from '../desk/desk';
import { isUnder } from '../desk/groups';
import { type Outcome, done, refused } from '../desk/outcome';
import type { Terminal } from '../terminal/terminal';
import type { Lane, Spot, Standing } from './board';
import { asTheirs, boardOf, isSameSpot, isSameStanding, withStanding, withoutWish } from './cards';
import { namedByAgent, namedIn } from './turn';
import { type Stage, type Workflow, isSameName } from './workflow';

const LATER = 'Go on with your work, and do not call this again before your next stage.';
/** What an agent hears that would pass by a stage where the person is asked first. */
export const NOT_YET = 'Not yet: the person wants to look first. End your turn now. Gripterm tells you when you may go on. After more work here ask again.';
/** As much of a wrong name as somebody has to see. */
const MOST_OF_A_NAME = 60;

interface Work {
  readonly lane: Lane;
  readonly workflow: Workflow;
  readonly stands: Standing & { readonly at: Spot };
}
/** The workflow this terminal is in; null when it is in none that anybody can read. */
function workOf(desk: Desk, { stands = { at: null } }: Terminal): Work | null {
  const { at } = stands;
  const lane = at === null ? undefined : boardOf(desk).lanes.find(({ id }) => isSameName(id, at.workflow));
  return at === null || lane?.workflow === undefined || lane.workflow === null ? null : { lane, workflow: lane.workflow, stands: { ...stands, at } };
}

/** Why the agent here does not say at which stage it is, for that agent; null when it does. Nothing of that is a mistake of its own. */
export function whyNoStage(desk: Desk, terminal: Terminal): string | null {
  if (isUnder(desk.terminals, terminal)) return 'This terminal stands below another one, and its work is part of the work there. Go on with it, and do not call this again.';
  const work = workOf(desk, terminal);
  if (work === null) return `The person has not put this terminal into a workflow. ${LATER}`;
  return work.workflow.agentsMove ? null : `The person moves the terminals of this workflow. ${LATER}`;
}

/** What there is to say for an agent that may: the stages of its workflow and who takes part there, by their names. They are empty when it is in none. Null when it may not. */
export function stagesFor(desk: Desk, terminal: Terminal): { readonly stages: readonly string[]; readonly people: readonly string[] } | null {
  const isOffered = !isUnder(desk.terminals, terminal) && boardOf(desk).lanes.some(({ workflow }) => workflow?.agentsMove === true);
  if (!isOffered) return null;
  const { stages, people } = workOf(desk, terminal)?.workflow ?? { stages: [], people: [] };
  return { stages: stages.map(({ name }) => name), people };
}

/** By its name, or as its file calls it. */
const stageIn = ({ stages }: Workflow, name: string): Stage | undefined => stages.find((one) => isSameName(one.name, name)) ?? stages.find(({ id }) => isSameName(id, name));
const noSuch = (name: string, { stages }: Workflow): string => `There is no stage "${name.length > MOST_OF_A_NAME ? `${name.slice(0, MOST_OF_A_NAME)}\u2026` : name}" here. These are the stages: ${stages.map((one) => one.name).join(', ')}. Name one of them.`;

/** On the way there lies a stage that nobody leaves without the person. Back an agent goes without asking, and so does one whose own stage is gone. */
function isAsked({ stages }: Workflow, { stage }: Spot, to: Stage): boolean {
  const from = stages.findIndex(({ id }) => isSameName(id, stage));
  return from !== -1 && stages.slice(from, Math.max(from, stages.indexOf(to))).some(({ askMe }) => askMe);
}

/** It has heard by now that it may be where it is, or has gone on. */
function withoutLeave(stands: Standing): Standing {
  const { mayGo, ...rest } = stands;
  return mayGo === undefined ? stands : rest;
}

/** Which stage an agent has named, whom it waits for there, and when that was. */
interface Named {
  readonly stage: Stage;
  readonly who: string | null;
  readonly now: number;
}

/** The card stays, and the person is asked. What it was allowed before is not what it asks for now. */
function asksToGo(desk: Desk, { address: { number } }: Terminal, { stands }: Work, { stage, who, now }: Named): Outcome {
  const wish = { stage: stage.id, since: now, ...(who === null ? {} : { waitsFor: who }) };
  return { ...done(withStanding(desk, number, { ...withoutWish(stands), wish })), but: NOT_YET };
}

/** What was offered to say there, and for whom it stands there, is as it was when it has only named the same stage again. */
function namedAgain({ offers, isLent }: Standing, after: Standing): Standing {
  return { ...after, ...(offers === undefined || after.awaits !== undefined ? {} : { offers }), ...(isLent === undefined ? {} : { isLent }) };
}

function goesThere(desk: Desk, { address, address: { number } }: Terminal, { lane, stands }: Work, { stage, who, now }: Named): Outcome {
  const [before, at] = [withoutLeave(stands), { workflow: lane.id, stage: stage.id }];
  const after = namedByAgent(asTheirs(before, at), who, now);
  if (!isSameSpot(stands, after)) return done(change(withStanding(desk, number, after), address, { movedFrom: before }));
  return done(before === stands && isSameStanding(stands, after) ? desk : withStanding(desk, number, namedAgain(stands, after)));
}

/** The agent in this terminal says at which stage it is from now on, and whom it waits for there. Past one that asks first it only asks. */
export function comeTo(desk: Desk, terminal: Terminal, { stage: named, waitsFor }: Omit<Extract<Deed, { kind: 'at-stage' }>, 'kind'>, now: number): Outcome {
  const [why, work] = [whyNoStage(desk, terminal), workOf(desk, terminal)];
  if (why !== null || work === null) return refused(why ?? LATER);
  const { workflow, stands } = work;
  const name = named.trim();
  const stage = stageIn(workflow, name);
  if (stage === undefined) return refused(noSuch(name, workflow));
  const how = { stage, who: waitsFor === undefined ? null : namedIn(waitsFor, workflow.people), now };
  return isAsked(workflow, stands.at, stage) ? asksToGo(desk, terminal, work, how) : goesThere(desk, terminal, work, how);
}
