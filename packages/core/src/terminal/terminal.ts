import type { Address } from './address';
import type { Places } from './places';
import type { TerminalState } from './state';

/** What the agent's own program calls this conversation. With it the conversation can be gone on with. */
export interface Conversation {
  readonly id: string;
}

export interface Terminal {
  readonly address: Address;
  readonly name: string;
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
