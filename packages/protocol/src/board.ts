import { type Address, type Awaited, type Desk, type Lane, type Spot, type Stage, type StageNow, type Standing, type Workflow, type WorkflowChange, type Wrong, boardOf, findSpot, inOrder } from '@gripterm/core';
import { address } from './address';
import { type Check, count, listOf, oneOf, orMissing, orNull, record, text, whole, word, yesOrNo } from './shape';

type StageView = Omit<Stage, 'more'>;
export interface WorkflowView extends Omit<Workflow, 'more' | 'stages'> {
  readonly stages: readonly StageView[];
}
export interface LaneView {
  /** The name of its file. */
  readonly id: string;
  /** Null when nobody could read the file yet. */
  readonly workflow: WorkflowView | null;
  /** Why nobody can read the file now, and in which line. What stands here is how it was before. */
  readonly wrong: Wrong | null;
}

/** Somebody the person waits for, and for how long already. */
export interface AwaitedView {
  readonly who: string;
  readonly forMs: number;
}

/** What is left of a terminal that was closed. */
interface ClosedView {
  readonly name: string;
  readonly agent: string;
  readonly note: string | null;
  readonly forMs: number;
  /** Its agent does not have the conversation any more. */
  readonly isLost: boolean;
}

export interface CardView {
  readonly address: Address;
  /** Null when it stands in no workflow. */
  readonly at: Spot | null;
  /** It stands there only because its stage is gone from the file. */
  readonly isGone: boolean;
  /** Whom the person waits for there. The card stands with the first of them. */
  readonly awaits: readonly AwaitedView[];
  /** The words of its stage are offered for its agent. */
  readonly offers: boolean;
  /** Null for a terminal in the list: the desk says what it does. */
  readonly closed: ClosedView | null;
}

/** What is on the board of workflows. It has a letter of its own: a terminal changes with every breath of its agent, and its place seldom. */
export interface BoardLetter {
  readonly kind: 'board';
  readonly lanes: readonly LaneView[];
  /** All terminals and all that were closed, in the order in which they stand there. */
  readonly cards: readonly CardView[];
  /** The person has done something that they can take back. */
  readonly canUndo: boolean;
}

export const isSpot = record<Spot>({ workflow: text, stage: text });
export const isAwaited = record<AwaitedView>({ who: text, forMs: count });
export const awaitedView = ({ who, since }: Awaited, now: number): AwaitedView => ({ who, forMs: Math.max(0, now - since) });
/** By any names a person has given. */
const named = <Value>(check: Check<Value>): Check<Readonly<Record<string, Value>>> => (value): value is Readonly<Record<string, Value>> => record<object>({})(value) && Object.values(value).every(check);
type Change<What extends WorkflowChange['what']> = Extract<WorkflowChange, { readonly what: What }>;
const stageNow = record<StageNow>({ name: orMissing(text), say: orMissing(text), optional: orMissing(yesOrNo), backTo: orMissing(orNull(text)), tooOften: orMissing(orNull(count)), askMe: orMissing(yesOrNo) });
/** What a page may want changed of a workflow. Whether it can be so the core decides. */
export const isWorkflowChange: Check<WorkflowChange> = oneOf<WorkflowChange>(
  record<Change<'widths'>>({ what: word('widths'), widths: named(orNull(count)) }),
  record<Change<'name'>>({ what: word('name'), name: text }),
  record<Change<'agents-move'>>({ what: word('agents-move'), isOn: yesOrNo }),
  record<Change<'add-person'>>({ what: word('add-person'), who: text }),
  record<Change<'rename-person'>>({ what: word('rename-person'), who: text, name: text }),
  record<Change<'drop-person'>>({ what: word('drop-person'), who: text }),
  record<Change<'does'>>({ what: word('does'), stage: text, who: text, does: orNull(text) }),
  record<Change<'add-stage'>>({ what: word('add-stage'), name: text, before: orNull(text) }),
  record<Change<'stage'>>({ what: word('stage'), stage: text, now: stageNow }),
  record<Change<'move-stage'>>({ what: word('move-stage'), stage: text, before: orNull(text) }),
  record<Change<'drop-stage'>>({ what: word('drop-stage'), stage: text, to: orNull(text) }),
);
const stage = record<StageView>({ id: text, name: text, say: text, optional: yesOrNo, backTo: orNull(text), tooOften: orNull(count), askMe: yesOrNo, with: named(text) });
const workflow = record<WorkflowView>({ name: text, agentsMove: yesOrNo, people: listOf(text), widths: named(count), stages: listOf(stage) });

export const isBoardLetter: Check<BoardLetter> = record<BoardLetter>({
  kind: word('board'),
  lanes: listOf(record<LaneView>({ id: text, workflow: orNull(workflow), wrong: orNull(record<Wrong>({ why: text, line: orNull(whole) })) })),
  cards: listOf(record<CardView>({ address, at: orNull(isSpot), isGone: yesOrNo, awaits: listOf(isAwaited), offers: yesOrNo, closed: orNull(record<ClosedView>({ name: text, agent: text, note: orNull(text), forMs: count, isLost: yesOrNo })) })),
  canUndo: yesOrNo,
});

const stageView = ({ id, name, say, optional, backTo, tooOften, askMe, with: whom }: Stage): StageView => ({ id, name, say, optional, backTo, tooOften, askMe, with: whom });
const workflowView = ({ name, agentsMove, people, widths, stages }: Workflow): WorkflowView => ({ name, agentsMove, people, widths, stages: stages.map(stageView) });

/** Where somebody was put, whether that is still there or not. */
type Wanted = Pick<CardView, 'address' | 'closed'> & { readonly stands: Standing };
function cardView(lanes: readonly Lane[], { address: where, closed, stands: { at: wanted, awaits = [], offers } }: Wanted, now: number): CardView {
  const at = findSpot(lanes, wanted)?.at ?? null;
  return { address: where, at, isGone: wanted !== null && at === null, awaits: awaits.map((one) => awaitedView(one, now)), offers: offers === true, closed };
}

/** The board as a page may see it, wherever that is: it hears of no folder and of no conversation. */
export function boardLetter(desk: Desk, now: number): BoardLetter {
  const { lanes, closed, steps } = boardOf(desk);
  const all = new Map<number, Wanted>([
    ...closed.map(({ address: { machine, number }, name, agent, note = null, closedAt, stands, isLost = false }) => [number, { address: { machine, number }, stands, closed: { name, agent, note, forMs: Math.max(0, now - closedAt), isLost } }] as const),
    ...desk.terminals.map(({ address: where, stands = { at: null } }) => [where.number, { address: where, stands, closed: null }] as const),
  ]);
  const cards = inOrder(desk).flatMap((number) => { const card = all.get(number); return card === undefined ? [] : [cardView(lanes, card, now)]; });
  return { kind: 'board', lanes: lanes.map(({ id, workflow: read, wrong }) => ({ id, workflow: read === null ? null : workflowView(read), wrong })), cards, canUndo: steps.length > 0 };
}
