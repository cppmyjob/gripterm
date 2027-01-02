import type { Desk } from '../desk/desk';
import { isUnder } from '../desk/groups';
import type { Terminal } from '../terminal/terminal';
import type { Lane, Spot, Standing } from './board';
import { boardOf } from './cards';
import { type Stage, type Workflow, isSameName } from './workflow';

export const LATER = 'Go on with your work, and do not call this again before your next stage.';
/** As much of a wrong name as somebody has to see. */
const MOST_OF_A_NAME = 60;

/** The workflow a terminal is in, and where it stands there. */
export interface Work {
  readonly lane: Lane;
  readonly workflow: Workflow;
  readonly stands: Standing & { readonly at: Spot };
}
/** The workflow this terminal is in; null when it is in none that anybody can read. */
export function workOf(desk: Desk, { stands = { at: null } }: Terminal): Work | null {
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

/** Its agent may move the card that stands there, and does not know so: it has asked too early what it can do. It hears of it when it is started again. */
export const hasNotHeard = (desk: Desk, terminal: Terminal): boolean => terminal.knowsStages === false && whyNoStage(desk, terminal) === null;

/** What there is to say for an agent that may: the stages of its workflow and who takes part there, by their names. They are empty when it is in none. Null when it may not. */
export function stagesFor(desk: Desk, terminal: Terminal): { readonly stages: readonly string[]; readonly people: readonly string[] } | null {
  const isOffered = !isUnder(desk.terminals, terminal) && boardOf(desk).lanes.some(({ workflow }) => workflow?.agentsMove === true);
  if (!isOffered) return null;
  const { stages, people } = workOf(desk, terminal)?.workflow ?? { stages: [], people: [] };
  return { stages: stages.map(({ name }) => name), people };
}

/** Where one that it has opened works, when it has said that by the name of a stage; or why nobody knows. */
export function partNamed(desk: Desk, terminal: Terminal, name: string): { readonly at: Spot } | { readonly why: string | null } {
  const work = whyNoStage(desk, terminal) === null ? workOf(desk, terminal) : null;
  if (work === null) return { why: null };
  const stage = stageIn(work.workflow, name.trim());
  return stage === undefined ? { why: noSuch(name.trim(), work.workflow) } : { at: { workflow: work.lane.id, stage: stage.id } };
}

/** The command a text begins with; empty when it begins with something else. One agent is given it with a slash, and another one with a dollar. */
export const commandOf = (text: string): string => /^\s*([/$]\S+)/u.exec(text)?.[1] ?? '';
/** What stands before the colon, null when there is none, and the name itself. */
function partsIn(command: string): readonly [from: string | null, name: string] {
  const colon = command.lastIndexOf(':');
  return colon === -1 ? [null, command.slice(1)] : [command.slice(1, colon), command.slice(colon + 1)];
}
/** Whatever it is given with. One that comes with a plugin may have the name of that before its own, and nobody has to write it. */
export function isSameCommand(one: string, other: string): boolean {
  const [[from, name], [its, called]] = [partsIn(one), partsIn(other)];
  return name !== '' && name === called && (from === null || its === null || from === its);
}
/** The stage whose words begin with the same command as these. When there are several nobody can say which. */
function byWords({ stages }: Workflow, words: string): Stage | undefined {
  const command = commandOf(words);
  const all = command === '' ? [] : stages.filter(({ say }) => isSameCommand(commandOf(say), command));
  return all.length === 1 ? all[0] : undefined;
}

/** At which stage of its work the new one works that the agent here opens, or the one it gives new work to: as it has said, or as the first `words` for that one tell. Nothing when nobody knows; null is a name that no stage has, and then nobody guesses. */
export function partOf(desk: Desk, terminal: Terminal, at: Spot | null | undefined, words = ''): Pick<Terminal, 'stands'> {
  const work = whyNoStage(desk, terminal) === null ? workOf(desk, terminal) : null;
  if (work === null || at === null) return {};
  const { lane, workflow: { stages } } = work;
  const stage = at === undefined || !isSameName(at.workflow, lane.id) ? byWords(work.workflow, words) : stages.find(({ id }) => isSameName(id, at.stage));
  return stage === undefined ? {} : { stands: { at: { workflow: lane.id, stage: stage.id }, leads: true } };
}

/** By its name, or as its file calls it. */
export const stageIn = ({ stages }: Workflow, name: string): Stage | undefined => stages.find((one) => isSameName(one.name, name)) ?? stages.find(({ id }) => isSameName(id, name));
export const noSuch = (name: string, { stages }: Workflow): string => `There is no stage "${name.length > MOST_OF_A_NAME ? `${name.slice(0, MOST_OF_A_NAME)}\u2026` : name}" here. These are the stages: ${stages.map((one) => one.name).join(', ')}. Name one of them.`;
