import { type Address, type Awaited, type ClosedCard, type Desk, type Lane, type Spot, type Stage, type StageNow, type Standing, type Step, type Waited, type Workflow, type WorkflowChange, type Wrong, boardOf, findSpot, firstWordsOf, inOrder, spentBy } from '@gripterm/core';
import { address } from './address';
import { countsLately } from './done';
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
  /** So many pieces of work the person has called done there of late. Left out when there never were any. */
  readonly done?: number | undefined;
}

/** Somebody the person waits for, and for how long already. */
export interface AwaitedView {
  readonly who: string;
  readonly forMs: number;
}

/** Its agent would go on to this stage, and the person has to say whether it may. */
export interface WishView {
  readonly stage: string;
  readonly forMs: number;
  /** They have said something to it since, so it does not call them any more. */
  readonly isKnown: boolean;
}

/** So long a card was at this stage altogether, and so often. It may stand there now. */
export interface SpentView {
  readonly stage: string;
  readonly ms: number;
  readonly times: number;
  /** And so long the person has waited there for somebody. All those who do not take part in the workflow are together, without a name. */
  readonly waited: readonly Waited[];
}

/** What is left of a terminal that was closed, or what was put down for one that nobody has opened yet. */
interface ClosedView {
  readonly name: string;
  readonly agent: string;
  readonly note: string | null;
  readonly forMs: number;
  /** So long ago the person has put it somewhere, or has begun or ceased to wait for somebody there. Left out when they have not since it was closed. */
  readonly lastMs?: number | undefined;
  /** Its agent does not have the conversation any more. */
  readonly isLost: boolean;
  /** Nobody has begun with it yet, and these words its agent would hear first. Empty when that is to wait for the person. Left out for what was a terminal. */
  readonly begins?: string | undefined;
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
  /** Left out when its agent asks for nothing. */
  readonly wish?: WishView | undefined;
  /** Its own agent has put it there the last, or it has gone there after those that one has opened. The person can have it back where it was. Left out when that is not so. */
  readonly moved?: 'after-its-agents' | 'by-its-agent' | undefined;
  /** Of one that stands below another: the person has said that it is there, so its line stands there also when it does nothing. Left out when that is not so. */
  readonly isSaid?: boolean | undefined;
  /** Left out when nobody knows. */
  readonly spent?: readonly SpentView[] | undefined;
  /** Null for a terminal in the list: the desk says what it does. */
  readonly closed: ClosedView | null;
}

/** The card of this terminal, or its line in the card of another one, is at this stage now because its agent was given this command. */
interface StepView {
  readonly number: number;
  readonly at: Spot;
  readonly command: string;
  /** Another number each time: a time by the clock of that machine, so it says nothing more. */
  readonly id: number;
  readonly agoMs: number;
}

/** What is on the board of workflows. It has a letter of its own: a terminal changes with every breath of its agent, and its place seldom. */
export interface BoardLetter {
  readonly kind: 'board';
  readonly lanes: readonly LaneView[];
  /** All terminals and all that were closed, in the order in which they stand there. */
  readonly cards: readonly CardView[];
  /** The person has done something that they can take back. */
  readonly canUndo: boolean;
  /** That was to give an agent a command, and its card has gone to the stage that is for it. Left out when it was something else. */
  readonly step?: StepView | undefined;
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
  lanes: listOf(record<LaneView>({ id: text, workflow: orNull(workflow), wrong: orNull(record<Wrong>({ why: text, line: orNull(whole) })), done: orMissing(count) })),
  cards: listOf(record<CardView>({ address, at: orNull(isSpot), isGone: yesOrNo, awaits: listOf(isAwaited), offers: yesOrNo, wish: orMissing(record<WishView>({ stage: text, forMs: count, isKnown: yesOrNo })), moved: orMissing(word('after-its-agents', 'by-its-agent')), isSaid: orMissing(yesOrNo), spent: orMissing(listOf(record<SpentView>({ stage: text, ms: count, times: count, waited: listOf(record<Waited>({ who: text, ms: count })) }))), closed: orNull(record<ClosedView>({ name: text, agent: text, note: orNull(text), forMs: count, lastMs: orMissing(count), isLost: yesOrNo, begins: orMissing(text) })) })),
  canUndo: yesOrNo,
  step: orMissing(record<StepView>({ number: count, at: isSpot, command: text, id: count, agoMs: count })),
});

const stageView = ({ id, name, say, optional, backTo, tooOften, askMe, with: whom }: Stage): StageView => ({ id, name, say, optional, backTo, tooOften, askMe, with: whom });
const workflowView = ({ name, agentsMove, people, widths, stages }: Workflow): WorkflowView => ({ name, agentsMove, people, widths, stages: stages.map(stageView) });

/** Where somebody was put, whether that is still there or not. */
type Wanted = Pick<CardView, 'address' | 'closed' | 'moved'> & { readonly stands: Standing };
/** To a stage that is there. */
function wishView(lanes: readonly Lane[], { at, wish }: Standing, now: number): Pick<CardView, 'wish'> {
  const found = at === null || wish === undefined ? null : findSpot(lanes, { ...at, stage: wish.stage });
  return found === null || wish === undefined ? {} : { wish: { stage: found.stage.id, forMs: Math.max(0, now - wish.since), isKnown: wish.isKnown === true } };
}
function cardView(lanes: readonly Lane[], { stands, closed, ...card }: Wanted, now: number): CardView {
  const { at: wanted, awaits = [], offers, own, isSaid } = stands;
  const at = findSpot(lanes, wanted)?.at ?? null;
  const spent = spentBy(lanes, stands, now).map(({ waited = [], ...stays }) => ({ ...stays, waited }));
  return { ...card, at, isGone: wanted !== null && at === null, awaits: awaits.map((one) => awaitedView(one, now)), offers: offers === true, ...wishView(lanes, stands, now), ...(isSaid === true && own === undefined ? { isSaid } : {}), ...(spent.length === 0 ? {} : { spent }), closed };
}

/** Where it was before is still there. */
const canGoBack = (lanes: readonly Lane[], from: Standing | null): boolean => from !== null && (from.at === null || findSpot(lanes, from.at) !== null);

/** As much of the words as anybody reads on a card. */
const MOST_OF_THE_WORDS = 300;
function closedView(desk: Desk, card: ClosedCard, now: number): ClosedView {
  const { name, agent, note = null, closedAt, lastAt, isLost = false, later } = card;
  return { name, agent, note, forMs: Math.max(0, now - closedAt), ...(lastAt === undefined ? {} : { lastMs: Math.max(0, now - lastAt) }), isLost, ...(later === undefined ? {} : { begins: firstWordsOf(desk, card).slice(0, MOST_OF_THE_WORDS) }) };
}

function stepView(last: Step | undefined, now: number): Pick<BoardLetter, 'step'> {
  if (last?.kind !== 'card' || last.told === undefined || last.own.after.at === null) return {};
  const { own: { number, after: { at } }, told: { command, at: id } } = last;
  return { step: { number, at, command, id, agoMs: Math.max(0, now - id) } };
}

/** The board as a page may see it, wherever that is: it hears of no folder and of no conversation. */
export function boardLetter(desk: Desk, now: number): BoardLetter {
  const { lanes, closed, steps } = boardOf(desk);
  const all = new Map<number, Wanted>([
    ...closed.map((card) => [card.address.number, { address: card.address, stands: card.stands, closed: closedView(desk, card, now) }] as const),
    ...desk.terminals.map(({ address: where, stands = { at: null }, movedFrom = null, hasFollowed = false }) => [where.number, { address: where, stands, ...(canGoBack(lanes, movedFrom) ? { moved: hasFollowed ? 'after-its-agents' as const : 'by-its-agent' as const } : {}), closed: null }] as const),
  ]);
  const cards = inOrder(desk).flatMap((number) => { const card = all.get(number); return card === undefined ? [] : [cardView(lanes, card, now)]; });
  const doneOf = countsLately(desk, now);
  const laneView = ({ id, workflow: read, wrong }: Lane): LaneView => { const done = doneOf(id); return { id, workflow: read === null ? null : workflowView(read), wrong, ...(done === null ? {} : { done }) }; };
  return { kind: 'board', lanes: lanes.map(laneView), cards, canUndo: steps.length > 0, ...stepView(steps.at(-1), now) };
}
