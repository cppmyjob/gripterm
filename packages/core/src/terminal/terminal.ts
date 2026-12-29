import type { Address } from './address';
import type { Places } from './places';
import type { TerminalState } from './state';

/** What the agent's own program calls this conversation. With it the conversation can be gone on with. */
export interface Conversation {
  readonly id: string;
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

export interface Terminal {
  readonly address: Address;
  /** What stands in the list, and nobody else has it there. */
  readonly name: string;
  /** Null, or left out, when nobody has written a name. Then the terminal is called as its agent calls the conversation. */
  readonly written?: Written | null;
  /** Which agent runs here, by its short word. */
  readonly agent: string;
  readonly folder: string;
  /** Left out when there are none beside that folder. */
  readonly places?: Places;
  readonly state: TerminalState;
  /** When this state began, by the clock of the machine. */
  readonly since: number;
  readonly conversation: Conversation | null;
  /** Something stands in the line of the agent that nobody has sent. Left out while nobody has looked. */
  readonly begun?: boolean;
}
