import { type Stage, type Workflow, asFile, asWidth, isSameName, workflowIn } from './workflow';

/** What a person changes of a workflow, each one step. Stages are named by their ids, and people by their names. */
export type WorkflowChange =
  /** How wide these columns are from now on. Null is as wide as usual. */
  | { readonly what: 'widths'; readonly widths: Readonly<Record<string, number | null>> }
  | { readonly what: 'name'; readonly name: string }
  | { readonly what: 'agents-move'; readonly isOn: boolean }
  | { readonly what: 'add-person'; readonly who: string }
  | { readonly what: 'rename-person'; readonly who: string; readonly name: string }
  | { readonly what: 'drop-person'; readonly who: string }
  /** What somebody does at a stage. Null: they take no part there. */
  | { readonly what: 'does'; readonly stage: string; readonly who: string; readonly does: string | null }
  /** Before that stage, or at the end. */
  | { readonly what: 'add-stage'; readonly name: string; readonly before: string | null }
  | { readonly what: 'stage'; readonly stage: string; readonly now: StageNow }
  | { readonly what: 'move-stage'; readonly stage: string; readonly before: string | null }
  /** Those who stand there go to the stage `to`. */
  | { readonly what: 'drop-stage'; readonly stage: string; readonly to: string | null };

/** What is different at a stage. Whatever is left out stays as it is. */
export type StageNow = Partial<Pick<Stage, 'askMe' | 'backTo' | 'name' | 'optional' | 'say' | 'tooOften'>>;

type Of<What extends WorkflowChange['what']> = Extract<WorkflowChange, { what: What }>;

const OF_A_STAGE = ['name', 'say', 'optional', 'backTo', 'tooOften', 'askMe'] as const;
/** Only what a person changes there. By its id everybody knows the stage, so that stays. */
const onlyKnown = (now: StageNow): StageNow => Object.fromEntries(OF_A_STAGE.filter((field) => now[field] !== undefined).map((field) => [field, now[field]]));

/** The same with other names for the fields: null takes one away. */
const renamed = <Value>(all: Readonly<Record<string, Value>>, nameOf: (name: string) => string | null): Readonly<Record<string, Value>> => Object.fromEntries(Object.entries(all).flatMap(([name, value]) => { const now = nameOf(name); return now === null ? [] : [[now, value] as const]; }));

function withWidths(workflow: Workflow, { widths }: Of<'widths'>): Workflow {
  const all = Object.entries<number | null>({ ...workflow.widths, ...widths }).flatMap(([column, width]) => (width === null ? [] : [[column, asWidth(width)]] as const));
  return { ...workflow, widths: Object.fromEntries(all) };
}

/** Everywhere in the workflow this person is called so from now on, or is not there any more. */
function withPerson({ people, widths, stages, ...rest }: Workflow, who: string, now: string | null): Workflow {
  const nameOf = (name: string): string | null => (isSameName(name, who) ? now : name);
  return { ...rest, people: people.map(nameOf).filter((name) => name !== null), widths: renamed(widths, nameOf), stages: stages.map((stage) => ({ ...stage, with: renamed(stage.with, nameOf) })) };
}

const withStage = (workflow: Workflow, id: string, difference: (stage: Stage) => Partial<Stage>): Workflow => ({ ...workflow, stages: workflow.stages.map((stage) => (stage.id === id ? { ...stage, ...difference(stage) } : stage)) });

/** A new one gets its number from its name. */
const fresh = (name: string): Stage => ({ id: '', name, say: '', optional: false, backTo: null, tooOften: null, askMe: false, with: {}, more: {} });

/** Before that one, or at the end when it is not there. */
function inserted<One extends Pick<Stage, 'id'>>(stages: readonly One[], stage: One, before: string | null): readonly One[] {
  const place = stages.findIndex(({ id }) => id === before);
  return stages.toSpliced(place === -1 ? stages.length : place, 0, stage);
}

/** The stages in another order: this one goes before that one, or to the end. Whoever has gone back to a stage that comes behind it now goes back to none. */
export function reordered<One extends Pick<Stage, 'backTo' | 'id'>>(stages: readonly One[], id: string, before: string | null): readonly One[] {
  const stage = stages.find((one) => one.id === id);
  if (stage === undefined || before === id) return stages;
  const all = inserted(stages.filter((one) => one !== stage), stage, before);
  const goesBack = (among: readonly One[], { id: own, backTo }: One): boolean => among.findIndex((other) => other.id === backTo) < among.findIndex((other) => other.id === own);
  return all.map((one) => (one.backTo !== null && goesBack(stages, one) && !goesBack(all, one) ? { ...one, backTo: null } : one));
}

/** Nothing goes back to it any more. */
const withoutStage = (workflow: Workflow, id: string): Workflow => ({ ...workflow, stages: workflow.stages.filter((stage) => stage.id !== id).map((stage) => (stage.backTo === id ? { ...stage, backTo: null } : stage)) });

const withDoing = (workflow: Workflow, { stage: id, who, does }: Of<'does'>): Workflow => withStage(workflow, id, ({ with: whom }) => ({ with: { ...renamed(whom, (name) => (isSameName(name, who) ? null : name)), ...(does === null ? {} : { [who]: does }) } }));

type AboutPeople = Extract<WorkflowChange, { who: string }>;
function withOther(workflow: Workflow, change: AboutPeople): Workflow {
  switch (change.what) {
    case 'add-person': return { ...workflow, people: [...workflow.people, change.who] };
    case 'rename-person': return withPerson(workflow, change.who, change.name);
    case 'drop-person': return withPerson(workflow, change.who, null);
    case 'does': return withDoing(workflow, change);
  }
}

/** As it would be then. Whether it can be so its file says. */
function changed(workflow: Workflow, change: WorkflowChange): Workflow {
  if ('who' in change) return withOther(workflow, change);
  switch (change.what) {
    case 'widths': return withWidths(workflow, change);
    case 'name': return { ...workflow, name: change.name };
    case 'agents-move': return { ...workflow, agentsMove: change.isOn };
    case 'add-stage': return { ...workflow, stages: inserted(workflow.stages, fresh(change.name), change.before) };
    case 'stage': return withStage(workflow, change.stage, () => onlyKnown(change.now));
    case 'move-stage': return { ...workflow, stages: reordered(workflow.stages, change.stage, change.before) };
    case 'drop-stage': return withoutStage(workflow, change.stage);
  }
}

/** Somebody may have written into the file meanwhile. */
function whyGone({ people, stages }: Workflow, change: WorkflowChange): string | null {
  const isStage = (id: string | null): boolean => stages.some((stage) => stage.id === id);
  if (('stage' in change && !isStage(change.stage)) || ('to' in change && change.to !== null && !isStage(change.to))) return 'This stage is not there any more.';
  return 'who' in change && change.what !== 'add-person' && !people.some((one) => isSameName(one, change.who)) ? `"${change.who}" does not take part any more.` : null;
}

/** The workflow after this change, held to the same limits as one that somebody writes by hand; or why it cannot be so. */
export function edited(workflow: Workflow, change: WorkflowChange): { readonly workflow: Workflow } | { readonly refused: string } {
  const why = whyGone(workflow, change);
  if (why !== null) return { refused: why };
  const read = workflowIn(asFile(changed(workflow, change)), workflow.name);
  return 'wrong' in read ? { refused: read.wrong.why } : read;
}
