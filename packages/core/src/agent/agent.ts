import type { TerminalState } from '../terminal/state';
import type { Conversation } from '../terminal/terminal';

/** What becomes known about an agent that runs. Its end is told by the terminal, not by the agent. */
export type AgentNews =
  | { readonly kind: 'state'; readonly state: Exclude<TerminalState, { kind: 'stopped' }> }
  | { readonly kind: 'conversation'; readonly id: string }
  /** It works in another one now, and that is where it has to be started next time. */
  | { readonly kind: 'folder'; readonly folder: string };

/** Added to an environment; null takes a name away. */
export type EnvChange = Readonly<Record<string, string | null>>;

/**
 * Starts the agent's own program once more, in the same folder, and brings back
 * what it printed; null when it failed. The environment is that of the terminal,
 * with `change` on top.
 */
export type Ask = (args: readonly string[], change?: EnvChange) => Promise<string | null>;

/** What the common code can offer an agent to learn its own state from. */
export interface Running {
  /** The number of the process, as the system and the agent's own listing name it. */
  readonly pid: number;
  readonly ask: Ask;
  /** The program gave its terminal another title. */
  readonly onTitle: (listener: (title: string) => void) => void;
  /** The screen began to change after a silence, or fell silent. */
  readonly onFlow: (listener: (flow: 'moves' | 'quiet') => void) => void;
  /** A person sent something to the program. */
  readonly onTyped: (listener: () => void) => void;
}

/** How one agent is started this time, and how to follow it from then on. */
export interface Launch {
  readonly args: readonly string[];
  readonly env: EnvChange;
  /** The conversation, when it is known before the agent has said a word. */
  readonly conversation: string | null;
  /** Follows the program until the returned function is called. */
  readonly follow: (running: Running, tell: (news: AgentNews) => void) => () => void;
}

export interface LaunchPlan {
  readonly name: string;
  readonly folder: string;
  /** The one to go on with; null for a fresh one. */
  readonly conversation: Conversation | null;
  /** An identifier nobody has used, for an agent that lets us choose. */
  readonly freshId: string;
  /** The environment the program will get, to find where the agent keeps its things. */
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly ask: Ask;
}

/** Why it is better not to start now, for the person who reads it. */
export interface NotNow {
  readonly refused: string;
}

/** Everything the program needs to know about one kind of agent. */
export interface Agent {
  /** The short word for files and letters. */
  readonly kind: string;
  /** What a person reads. */
  readonly title: string;
  /** The program to look for on this computer. */
  readonly command: string;
  readonly launch: (plan: LaunchPlan) => Promise<Launch | NotNow>;
}
