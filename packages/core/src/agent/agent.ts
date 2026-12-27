import type { TerminalState } from '../terminal/state';
import type { Conversation } from '../terminal/terminal';

/** What becomes known about an agent that runs. Its end is told by the terminal, not by the agent. */
export type AgentNews =
  | { readonly kind: 'state'; readonly state: Exclude<TerminalState, { kind: 'stopped' }> }
  | { readonly kind: 'conversation'; readonly id: string };

/** What the common code can offer an agent to learn its own state from. */
export interface Running {
  /** The number of the process, as the system and the agent's own listing name it. */
  readonly pid: number;
  /** Starts the same program once more, in the same folder and environment, and brings back what it printed; null when it failed. */
  readonly ask: (args: readonly string[]) => Promise<string | null>;
  /** The program gave its terminal another title. */
  readonly onTitle: (listener: (title: string) => void) => void;
  /** The screen began to change after a silence, goes on changing, or fell silent. */
  readonly onFlow: (listener: (flow: 'going' | 'moves' | 'quiet') => void) => void;
}

/** How one agent is started this time, and how to follow it from then on. */
export interface Launch {
  readonly args: readonly string[];
  /** Added to the environment of this program; null takes a name away. */
  readonly env: Readonly<Record<string, string | null>>;
  /** The conversation, when it is known before the agent has said a word. */
  readonly conversation: string | null;
  readonly follow: (running: Running, tell: (news: AgentNews) => void) => void;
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
}

/** Everything the program needs to know about one kind of agent. */
export interface Agent {
  /** The short word for files and letters. */
  readonly kind: string;
  /** What a person reads. */
  readonly title: string;
  /** The program to look for on this computer. */
  readonly command: string;
  readonly launch: (plan: LaunchPlan) => Launch;
}
