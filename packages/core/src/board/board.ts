import type { Chosen } from '../agent/works';
import type { Address } from '../terminal/address';
import type { Conversation, Written } from '../terminal/terminal';
import type { Wrong } from './json';
import { type Stage, type Workflow, isSameName, workflowIn } from './workflow';

/** A workflow on the board, by the name of its file. */
export interface Lane {
  readonly id: string;
  /** As it was when its file could be read the last time. Null when nobody has ever been able to. */
  readonly workflow: Workflow | null;
  /** Why nobody can read it now. The person may be writing it. */
  readonly wrong: Wrong | null;
}

/** One stage of one workflow. */
export interface Spot {
  readonly workflow: string;
  readonly stage: string;
}

/** Somebody the person waits for: one of those who take part in the workflow, or whoever or whatever they have written. */
export interface Awaited {
  readonly who: string;
  readonly since: number;
  /** The agent there has named them, and the person has not. Such a one stands behind those of the person. */
  readonly by?: 'agent';
}

/** Its agent would go on to this stage, and between lies one that nobody leaves without the person. */
export interface Wish {
  /** Of the same workflow. */
  readonly stage: string;
  readonly since: number;
  /** Whom it would wait for there. */
  readonly waitsFor?: string;
  /** The person has said something to it since, so it does not call them any more. Whether it may go they have not said. */
  readonly isKnown?: true;
}

/** So long the person has waited for this one. Those who take part in the workflow have their names, and all others together have none. */
export interface Waited {
  readonly who: string;
  readonly ms: number;
}
/** All the times at one stage together. */
export interface Stays {
  readonly stage: string;
  readonly ms: number;
  readonly times: number;
  readonly waited?: readonly Waited[] | undefined;
}
/** What lies behind a card in its workflow. Each stage is there only once, so it does not grow with every move. */
export interface Trail {
  /** Since when it stands at its stage. */
  readonly since: number;
  /** It had left that for a moment, and has come back then. */
  readonly backAt?: number | undefined;
  /** For whom the person has waited there since, and does not any more. */
  readonly waited?: readonly Waited[] | undefined;
  /** The time before this one. A card that is back soon has never left. */
  readonly last?: { readonly stage: string; readonly since: number; readonly until: number; readonly waited?: readonly Waited[] | undefined } | undefined;
  /** All the times before that. */
  readonly past?: readonly Stays[] | undefined;
}

/** Where a terminal stands on the board. */
export interface Standing {
  /** Null in no workflow. A stage that is gone from the file is remembered: it may come back. */
  readonly at: Spot | null;
  /** The first one first: the card stands with them. Left out when the person waits for nobody. */
  readonly awaits?: readonly Awaited[];
  /** All that was said there until then waits for them too, and not for the person. */
  readonly passedAt?: number;
  /** The one above it was closed, and it stands there for that one. The person has not said so. */
  readonly isLent?: true;
  /** And at this stage it has its own line as soon as that one is back, whatever becomes of the card until then. Left out when it is the same, or when nobody knows one. */
  readonly own?: Spot;
  /** The person has put it at this stage, and its agent has not heard the words of it. They are offered, and go only when the person sends them. Nobody writes that down. */
  readonly offers?: true;
  /** Only of one that stands below another: this is the stage of that work where it works itself, and somebody has said so. True when they have said it after the card was put where it is: then that may go after it. */
  readonly leads?: boolean;
  /** And the person was the last who has said so: its line stands there also as long as it has nothing to do. */
  readonly isSaid?: true;
  /** What its agent has asked the person. */
  readonly wish?: Wish;
  /** The person lets it go on to this stage, as it has asked to, and its agent has not heard so yet. */
  readonly mayGo?: true;
  /** How long it was where, and how often. Whoever puts a card somewhere leaves this out: it is counted in one place, see `withTrails`. */
  readonly trail?: Trail;
}

/** What stays of a terminal that was closed; or, with `later`, a piece of work that nobody has begun yet. */
export interface ClosedCard {
  readonly address: Address;
  readonly name: string;
  readonly written?: Written | null | undefined;
  readonly agent: string;
  readonly folder: string;
  readonly conversation: Conversation | null;
  readonly works?: Chosen | undefined;
  readonly note?: string | null | undefined;
  readonly stands: Standing;
  readonly closedAt: number;
  /** When the person has put it somewhere since, or has begun or ceased to wait for somebody there. Left out when they have not. */
  readonly lastAt?: number | undefined;
  /** Its agent does not have the conversation any more. That is known only since the person has wanted to go on with it, and is written down nowhere. */
  readonly isLost?: true;
  /** There was no terminal yet, and everything is known for one. `words` are the own ones of the person for its agent; without them it is to hear what the stage has for it where the card stands then. Left out for what was a terminal. */
  readonly later?: { readonly words?: string | undefined } | undefined;
}

/** So long a piece of work was at one stage altogether, by the name that had when it was done. */
export interface StageTime {
  readonly name: string;
  readonly ms: number;
  readonly times: number;
}
/** A piece of work that the person has called done: its card is not on the board any more, but in the list of its workflow. */
export interface Done {
  /** As it was then. */
  readonly card: ClosedCard;
  /** When they have said so. */
  readonly at: number;
  readonly stages: readonly StageTime[];
}

/** A card, or the line of one that stands below another, that stands otherwise since a step. */
export interface Went {
  /** Of its terminal. */
  readonly number: number;
  readonly before: Standing;
  readonly after: Standing;
  /** The stage where it stood was gone from the file already then. */
  readonly wasGone?: true;
  /** Its terminal was closed already then. */
  readonly wasClosed?: true;
}

/** The card of a closed terminal that has gone from the board, and who stood behind it there, the nearest one first. */
export interface Off {
  readonly card: ClosedCard;
  readonly below: readonly number[];
}

/** What the person has said to an agent, and when. */
export interface Told {
  readonly command: string;
  readonly at: number;
}

/** Something the person has done here, and what it takes to take it back. Everybody who stands otherwise because of it is among those who `went`. */
export type Step =
  /** With one card, or with the line of one that stands below another: that is its `own` way. `closed` is the card of a closed terminal as it was: it may be gone since, because they have taken it off. `below` stood behind it, the nearest one first. */
  | { readonly kind: 'card'; readonly name: string; readonly own: Went; readonly closed: ClosedCard | null; readonly below: readonly number[]; readonly went: readonly Went[]; readonly told?: Told }
  /** With a workflow: it is another one, it has come, or it has gone from the board. `off` are the cards of closed terminals that have gone with it. */
  | { readonly kind: 'workflow'; readonly id: string; readonly before: Lane | null; readonly after: Lane | null; readonly went: readonly Went[]; readonly off: readonly Off[] }
  /** They have put a piece of work on the board for later, or have written anew what it begins with. */
  | { readonly kind: 'put-down'; readonly before: ClosedCard | null; readonly after: ClosedCard; readonly went: readonly Went[] }
  /** They have taken it out of the list of what is done. */
  | { readonly kind: 'drop-done'; readonly entry: Done; readonly went: readonly Went[] }
  /** The terminals they have closed with one press. */
  | { readonly kind: 'closing'; readonly numbers: readonly number[]; readonly name: string; readonly went: readonly Went[] };

export interface Board {
  readonly lanes: readonly Lane[];
  readonly closed: readonly ClosedCard[];
  /** The cards by the numbers of their terminals, as the person has put them. Whoever is not in it comes after those who are. */
  readonly order: readonly number[];
  /** The last one at the end. They are written down nowhere. */
  readonly steps: readonly Step[];
  /** What the person has called done. Whoever goes from here goes from the disk too. */
  readonly done: readonly Done[];
}

export const NO_BOARD: Board = { lanes: [], closed: [], order: [], steps: [], done: [] };

/** What a file says now. When nobody can read it the lane stays as it was before. */
export function laneOf(id: string, text: string, before: Lane | undefined): Lane {
  const read = workflowIn(text, id);
  return 'wrong' in read ? { id, workflow: before?.workflow ?? null, wrong: read.wrong } : { id, workflow: read.workflow, wrong: null };
}

/** A stage that is there, with the names it has now. */
export interface Found {
  readonly at: Spot;
  readonly workflow: Workflow;
  readonly stage: Stage;
}

/** Where that is; null when the stage, or the whole workflow, is gone from the files. */
export function findSpot(lanes: readonly Lane[], at: Spot | null): Found | null {
  const lane = at === null ? undefined : lanes.find(({ id }) => isSameName(id, at.workflow));
  const workflow = lane?.workflow ?? null;
  const stage = workflow?.stages.find(({ id }) => isSameName(id, at?.stage ?? ''));
  return lane === undefined || workflow === null || stage === undefined ? null : { at: { workflow: lane.id, stage: stage.id }, workflow, stage };
}
