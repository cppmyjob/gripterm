import type { Works } from '../agent/works';
import type { Spot } from '../board/board';
import type { WorkflowChange } from '../board/edit';
import type { Address } from '../terminal/address';
import type { SentRemarks, ToSend } from '../terminal/terminal';

/**
 * Who wants it. Every command has an author from the first day: later a rule and
 * an agent give commands too, and it has to stay clear who did what.
 */
export type Author =
  | { readonly kind: 'person'; readonly at: 'away' | 'here' }
  | { readonly kind: 'rule'; readonly name: string }
  | { readonly kind: 'agent'; readonly terminal: Address };

export type Deed =
  /** With an earlier conversation of this agent, and how the person has read it is called, or with a fresh one. `works` is the model somebody has chosen, `words` are what the agent begins with, it stands in the group of `under`, and its card at this stage. For an agent null is a stage that nobody knows. It says which `answers` it waits for, and whether it `closes` by itself when its work is done. The person may begin with a `card` that has lain on the board for later: then the terminal has that. */
  | { readonly kind: 'open'; readonly name: string; readonly agent: string; readonly folder: string; readonly conversation?: { readonly id: string; readonly called: string } | undefined; readonly works?: Works | undefined; readonly words?: string | undefined; readonly under?: Address | undefined; readonly at?: Spot | null | undefined; readonly answers?: readonly string[] | undefined; readonly closes?: boolean | undefined; readonly card?: Address | undefined }
  /** Takes it off the list of folders that is offered for a new terminal. Nothing happens to the folder. */
  | { readonly kind: 'forget-folder'; readonly folder: string }
  /** Ends its program at once. */
  | { readonly kind: 'close'; readonly terminal: Address }
  /** Takes it off the list. Its program ends a moment later, and until then it can be brought back. */
  | { readonly kind: 'let-go'; readonly terminal: Address }
  /** The same with all those in its group who have done their work. They come back together too. */
  | { readonly kind: 'close-finished'; readonly terminal: Address }
  | { readonly kind: 'bring-back'; readonly terminal: Address }
  | { readonly kind: 'rename'; readonly terminal: Address; readonly name: string }
  /** Any words of their own about it; none take the note away. */
  | { readonly kind: 'note'; readonly terminal: Address; readonly note: string }
  /** Takes away the reason to come that stands in the list, without an answer. */
  | { readonly kind: 'dismiss'; readonly terminal: Address }
  /** To another place in the list: before this one, or to the end. */
  | { readonly kind: 'move'; readonly terminal: Address; readonly before: Address | null }
  /** The person wants to see this folder beside the one the terminal was opened in, or does not want to any more. */
  | { readonly kind: 'add-folder' | 'drop-folder'; readonly terminal: Address; readonly folder: string }
  /** The person knows of all the folders that have come there by themselves. */
  | { readonly kind: 'seen-folders'; readonly terminal: Address }
  /** Starts the program of a stopped terminal again: in its conversation, or in a fresh one. */
  /** `byItself` when nobody has wanted that: the program starts again what was running in the evening. */
  | { readonly kind: 'restart'; readonly terminal: Address; readonly fresh: boolean; readonly byItself?: boolean }
  /** The agent in this terminal gives one of the answers that somebody waits for who has opened it. */
  | { readonly kind: 'answer'; readonly terminal: Address; readonly answer: string }
  /** It wants the terminal with that number closed, which it has opened: when the work there is done, or at once. */
  | { readonly kind: 'end'; readonly terminal: Address; readonly other: number; readonly when: 'done' | 'now' }
  /** The program closes one that an agent wants closed at once. */
  | { readonly kind: 'close-wanted'; readonly terminal: Address }
  /** It writes any words `to` the terminal with that number, or to the one who has opened its own. One that it has opened works at this stage from then on. */
  | { readonly kind: 'write'; readonly terminal: Address; readonly to: number | null; readonly text: string; readonly at?: Spot | undefined }
  /** It has read what others have written to it. */
  | { readonly kind: 'read'; readonly terminal: Address }
  /** Whether it may go on writing `to` that terminal, after many messages without a word of the person. */
  | { readonly kind: 'let-write'; readonly terminal: Address; readonly to: number; readonly allowed: boolean }
  /** It says at which stage of its workflow it is from now on, by the name of that, and whom it waits for there. Where the person is to be asked first it only asks. */
  | { readonly kind: 'at-stage'; readonly terminal: Address; readonly stage: string; readonly waitsFor?: string | undefined }
  /** Whether it may go on to this stage, which it has asked for. */
  | { readonly kind: 'let-on'; readonly terminal: Address; readonly stage: string; readonly allowed: boolean }
  /** Its agent has moved its card, and the person wants that where it was. */
  | { readonly kind: 'put-back'; readonly terminal: Address }
  /** The person has said it themselves: nobody has to be told any more what came of the terminal with this number. */
  | { readonly kind: 'drop-owed'; readonly terminal: Address; readonly from: number }
  /** Its card goes to this stage, or into no workflow, and before that one when somebody says so. That tells nobody anything and starts nothing. With `who` it goes to the column of that one too, and the person waits for them from now on; null is the own column. */
  | { readonly kind: 'place'; readonly terminal: Address; readonly at: Spot | null; readonly before?: Address | null | undefined; readonly who?: string | null | undefined }
  /** The person waits for this one there, and for what was said there until now; or not any more, when it `isOver`. */
  | { readonly kind: 'wait-for'; readonly terminal: Address; readonly who: string; readonly isOver: boolean }
  /** The words of the stage its card has come to are not for its agent. */
  | { readonly kind: 'drop-offer'; readonly terminal: Address }
  /** The conversation of a closed terminal goes on in a new one, which has its card from now on; or a `fresh` one begins there. With a piece of work for later it begins. */
  | { readonly kind: 'go-on'; readonly terminal: Address; readonly fresh: boolean }
  /** The card of a closed terminal goes from the board. */
  | { readonly kind: 'take-off'; readonly terminal: Address }
  /** A piece of work lies on the board for later, at this stage or in no workflow, with everything a terminal needs to begin with it. Without `words` its agent is to hear what the stage has for it. With `card` it is the one that lies there, written anew. */
  | { readonly kind: 'put-down'; readonly name: string; readonly agent: string; readonly folder: string; readonly works?: Works | undefined; readonly words?: string | undefined; readonly at?: Spot | undefined; readonly card?: Address | undefined }
  /** Its work is done: the card of a closed terminal goes from the board into the list of its workflow. */
  | { readonly kind: 'is-done'; readonly terminal: Address }
  /** What stands in that list is not done after all. Its card is on the board again, and the same conversation goes on in a new terminal. */
  | { readonly kind: 'open-again'; readonly terminal: Address }
  /** It goes out of that list, and nothing is left of it on the disk. */
  | { readonly kind: 'drop-done'; readonly terminal: Address }
  /** One more workflow stands on the board, as this `text` of a file says. */
  | { readonly kind: 'add-workflow'; readonly text: string }
  /** It goes from the board, and its file to where the system keeps what was thrown away. Its terminals stay. */
  | { readonly kind: 'take-workflow-off'; readonly workflow: string }
  /** A workflow is another one from now on, and so is its file. */
  | { readonly kind: 'change-workflow'; readonly workflow: string; readonly change: WorkflowChange }
  /** What the person has done on the board the last is taken back. */
  | { readonly kind: 'undo' }
  | { readonly kind: 'type'; readonly terminal: Address; readonly text: string }
  /** Puts these words into the line where one writes to the agent, and sends them if that is wanted. Those that are sent may wait until the agent can hear them, when it is said what they are. With `remarks` it is a message of many lines, and has these in it. */
  | { readonly kind: 'put'; readonly terminal: Address; readonly text: string; readonly send: boolean; readonly waits?: ToSend['of'] | undefined; readonly remarks?: SentRemarks | undefined }
  /** The agent there has this command now, and its card goes to the stage that is for it. No page asks for that: the program has seen it. `isFirst` when its terminal was opened with it. */
  | { readonly kind: 'by-command'; readonly terminal: Address; readonly command: string; readonly isFirst: boolean }
  /** The words that wait there go now, or are not to be sent any more. */
  | { readonly kind: 'send-words-now' | 'take-words-back'; readonly terminal: Address };

export interface Command {
  readonly by: Author;
  readonly deed: Deed;
}
