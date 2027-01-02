import type { Chosen } from '../agent/works';
import type { Spot, Standing } from '../board/board';
import type { Address } from './address';
import type { Places } from './places';
import type { Reason } from './reason';
import type { TerminalState } from './state';

/** What the agent's own program calls this conversation. With it the conversation can be gone on with. */
export interface Conversation {
  readonly id: string;
  /** It has begun in this terminal, and the agent has not worked in it yet. */
  readonly isNew?: true;
}

/** What the person has called a terminal. That holds until they say something else. */
export interface Written {
  /** As they have written it. In the list a number may stand behind it. */
  readonly name: string;
  readonly at: number;
  /** The conversation it was written for; null while there was none. */
  readonly conversation: string | null;
  /** That one is called so already, or is not to be called so. */
  readonly isKnown: boolean;
}

/** How a terminal has come below another one: the person has put it there, or an agent has opened it, in the terminal with this number. The name is what that was called then. */
export type Origin = { readonly by: 'agent'; readonly number: number; readonly name: string } | { readonly by: 'person' };

/** The answer of the terminal with this number; null when it has stopped without one. */
export interface Owed {
  readonly from: number;
  readonly answer: string | null;
}

/** What the agent in the terminal with the number `from` has written to the one here. */
export interface Message {
  readonly from: number;
  readonly text: string;
  /** The agent here was told that there is something, and is not to be told so again. Left out until then. */
  readonly isTold?: boolean;
  /** So often it was told. */
  readonly told?: number;
}

/** What another agent has said to the one here, and it was brought there as it is. */
export interface Brought {
  readonly from: number;
  readonly text: string;
  readonly since: number;
}

/** What the agent here would write `to` the terminal with that number, when the person lets it. */
export interface Held {
  readonly to: number;
  readonly text: string;
  readonly since: number;
  /** The stage where that one works from then on. */
  readonly at?: Spot | undefined;
}

/** Which remarks a message has in it, and what the person says about all of them together. They are kept until the message has left the line of the agent. */
export interface SentRemarks {
  /** The file they are about. */
  readonly path: string;
  readonly ids: readonly number[];
  readonly words: string;
}

/** What the person has sent to the agent here from somewhere else in the window, and it could not hear yet. */
export interface ToSend {
  readonly text: string;
  /** What they are: the words of a stage, what is still to be done there, something written below a file, or remarks about places in it. */
  readonly of: 'file' | 'not-yet' | 'remarks' | 'stage';
  readonly remarks?: SentRemarks | undefined;
  /** How the turn has ended that they have waited for, when they do not go by themselves then. `unread` as long as nobody knows. */
  readonly end?: 'asked' | 'out-of-sight' | 'refused' | 'stopped' | 'unread' | undefined;
  /** When the turn has ended, as soon as somebody has said how. */
  readonly endedAt?: number | undefined;
  /** They go into the line of the agent just now. */
  readonly isLeaving?: true;
  /** Why that has not taken them. */
  readonly refused?: string;
}

export interface Terminal {
  readonly address: Address;
  /** What stands in the list, and nobody else has it there. */
  readonly name: string;
  /** Where it stands on the board. Left out by one that nobody has put anywhere. */
  readonly stands?: Standing;
  /** Where its card stood before its own agent has moved it. Null, or left out, when nobody has, or the person has done something with it since. It is written down nowhere. */
  readonly movedFrom?: Standing | null;
  /** Its card has gone from there after those it has opened, and its agent has not said so itself. */
  readonly hasFollowed?: boolean;
  /** Nobody has said a word there since it was opened, in no conversation. Left out when somebody has, and by every program before 0.1.10. */
  readonly isSilent?: boolean;
  /** It was a piece of work on the board before it was opened. So its card stays there when it is closed, also when nobody has said a word. */
  readonly wasTask?: true;
  /** Null, or left out, when nobody has written a name. Then the terminal is called as its agent calls the conversation. */
  readonly written?: Written | null;
  /** Those with the same number stand in one group, below the first of them. Left out by whoever has never been in one. */
  readonly group?: number;
  /** Left out for one that was opened by itself. It stays so when it becomes the first of its group. */
  readonly origin?: Origin;
  /** The words its agent can answer with, as the one has named them who has opened it. Left out when nobody has waited for one. */
  readonly answers?: readonly string[];
  /** The same words, as long as somebody waits for one of them. Null when nobody waits any more. */
  readonly expects?: readonly string[] | null;
  /** What they have written last was brought to it, and it may hear that only after it has answered: its program holds it back, or it has been in the middle of something. So it can answer once more than somebody waits for. */
  readonly hasOneMore?: boolean;
  /** They were told that it has stopped without one. */
  readonly saidStop?: boolean;
  /** An agent wants it to close by itself: when its work is `done`, when it has `answered` and its turn is over, or `now`, and then only the person before it keeps it. Null, or left out, for one that only the person closes. */
  readonly closes?: 'answered' | 'done' | 'now' | null;
  /** What the terminal is called whose agent has wanted that after it was opened. */
  readonly closedBy?: string;
  /** Whether the person has done something of their own there since an agent has opened it. Left out for one that they have opened, and by every program before 0.1.9: nobody knows then. */
  readonly hadPerson?: boolean;
  /** What this one has to be told of those it has opened, the first one first. It is written down nowhere. */
  readonly owed?: readonly Owed[];
  /** What its agent has not read yet. Like all of these it is written down nowhere. */
  readonly mail?: readonly Message[];
  /** The program of its agent asks Gripterm what there is to bring, and can bring it in the middle of a turn. Left out where it does not. */
  readonly isReached?: boolean;
  /** What there is now it could not bring, so that is typed into the line, as for everybody else. */
  readonly isByHand?: boolean;
  /** The last that was brought to it from another agent, until the turn is over in which it has come. */
  readonly brought?: Brought | null;
  /** Its agent has written to the one who has opened it, and nobody has come to an end with that yet: it has asked something, or has only told it. */
  readonly wrote?: 'asked' | 'told' | null;
  /** One of the two, this one or the one who has opened it, has gone on to another conversation. They have nothing to say to each other any more. */
  readonly isApart?: boolean;
  /** So often it has written to each of those it has opened, by their numbers, since the person has said something here. */
  readonly writes?: Readonly<Record<number, number>>;
  /** So many terminals its agent has opened since then. */
  readonly opens?: number;
  /** What was too often, and waits for the person. */
  readonly held?: readonly Held[];
  /** Which agent runs here, by its short word. */
  readonly agent: string;
  /** With which model it was started the last time, and how much that thinks. Left out when nobody has chosen one, or the other. */
  readonly works?: Chosen;
  readonly folder: string;
  /** Left out when there are none beside that folder. */
  readonly places?: Places;
  readonly state: TerminalState;
  /** When this state began, by the clock of the machine. */
  readonly since: number;
  /** When the question has come that stands there now, and another one stood there right before it. Null, or left out, for the first one: that has come with its state. */
  readonly asked?: number | null;
  readonly conversation: Conversation | null;
  /** What its agent is to begin with. Null when it has taken that, and left out when there is nothing. It is written down nowhere. */
  readonly firstWords?: string | null;
  /** Something stands in the line of the agent that nobody has sent. Left out while nobody has looked. */
  readonly begun?: boolean;
  /** Why the person should come here, by what the window has concluded. Left out, or null, when there is no reason. */
  readonly reason?: Reason | null;
  /** Its agent can say at which stage it is, or hears by itself as soon as it can. False when it has asked too early what it can do, and asks once more only at its next start. Null, or left out, as long as it has not asked. It is written down nowhere. */
  readonly knowsStages?: boolean | null;
  /** These words go to its agent as soon as that can hear them. Null, or left out, when there are none. Like all that was not sent it is written down nowhere. */
  readonly toSend?: ToSend | null;
  /** These words were sent to its agent, whose program knows no such command and has thrown them away. Null, or left out, when there are none, or the person has said something there since. It is written down nowhere. */
  readonly unknown?: { readonly words: string; readonly at: number } | null;
  /** The person has said something in the turn that is under way, and this is what stood there before. */
  readonly answered?: { readonly before: Reason | null } | null;
  /** How it was before the last turn has ended, and when that was. Its end may be told once more. The person may have been there, and it may have been scrolled up all the time. */
  readonly ended?: { readonly at: number; readonly answered: { readonly before: Reason | null } | null; readonly reason: Reason | null; readonly isSeen?: boolean; readonly isHidden?: boolean } | null;
  /** The agent has begun to work and has not come to rest since. */
  readonly isInTurn?: boolean;
  /** Its last turn has come to an end by itself, and that end was read. Null, or left out, as long as nobody has set it to work. */
  readonly isDone?: boolean | null;
  /** That end was a refusal of its service, so its work is broken off. */
  readonly isRefused?: boolean;
  /** How that was before the turn that is under way. */
  readonly wasDone?: boolean | null;
  /** Gripterm has just sent something to it, and nobody has seen its turn begin yet. */
  readonly isCalled?: boolean;
  /** Since when it has been at rest, when that was before this program was started. */
  readonly restedSince?: number | null;
  /** What the person has noted down about it. */
  readonly note?: string | null;
  /** It was written where nobody had said anything yet, so it goes along to an older conversation. */
  readonly isNoteAhead?: boolean;
}
