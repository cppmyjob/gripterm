import type { TerminalState } from '../terminal/state';
import type { Conversation } from '../terminal/terminal';
import type { Model, Worked, Works } from './works';

/** What becomes known about an agent that runs. Its end is told by the terminal, not by the agent. */
export type AgentNews =
  | { readonly kind: 'state'; readonly state: Exclude<TerminalState, { kind: 'stopped' }> }
  /** It is in another conversation now. One that `continues` goes on with the one before, which was cleared or made shorter. One that `isOld` was there already, and the person has gone back to it. */
  | { readonly kind: 'conversation'; readonly id: string; readonly continues?: true; readonly isOld?: true }
  /**
   * What the conversation is called now, or its first words; null when nobody has said anything
   * in it. `saidAt` is when the person has called it so, or has gone to one that was called so.
   * It is null when the agent has made that up.
   */
  | { readonly kind: 'name'; readonly name: string | null; readonly saidAt: number | null }
  /** Its conversation is called now as the terminal was when it was started. */
  | { readonly kind: 'knows-name' }
  /** It works in another one now, and that is where it has to be started next time. */
  | { readonly kind: 'folder'; readonly folder: string };

/** Added to an environment; null takes a name away. */
export type EnvChange = Readonly<Record<string, string | null>>;

/**
 * For a program that answers until nobody asks any more: what to say to it next, after all it
 * has printed so far. Nothing while its answer is not whole, and null when there is no more to
 * say. Then it goes.
 */
export type Talk = (printed: string) => string | null;

/**
 * Starts the agent's own program once more, in the same folder, and brings back
 * what it printed; null when it failed. The environment is that of the terminal,
 * with `change` on top.
 */
export type Ask = (args: readonly string[], change?: EnvChange, talk?: Talk) => Promise<string | null>;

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
  /** The person has told its program to take nothing from other conversations by itself. So it gets no addition that brings them. Left out when they have not. */
  readonly keepsToItself?: true;
  /** Follows the program until the returned function is called. */
  readonly follow: (running: Running, tell: (news: AgentNews) => void) => () => void;
}

/** Where the agents of this computer find Gripterm. */
export interface Door {
  readonly url: string;
  /** The name under which its terminal has the key. It never stands in a command line: everybody here can read those. */
  readonly keyIn: string;
  /** The folder of the addition to its program that brings messages. Left out, or null, when it gets none. */
  readonly addition?: string | null;
}

export interface LaunchPlan {
  /** What the person has called the terminal; null when nobody has called it anything. `isKnown` says that the conversation to go on with is not to be told. */
  readonly name: { readonly words: string; readonly isKnown: boolean } | null;
  readonly folder: string;
  /** The one to go on with; null for a fresh one. */
  readonly conversation: Conversation | null;
  /** An identifier nobody has used, for an agent that lets us choose. */
  readonly freshId: string;
  /** The environment the program will get, to find where the agent keeps its things. */
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly ask: Ask;
  /** On this it will draw. It changes nobody's settings for that. */
  readonly paper: 'dark' | 'light';
}

/** A conversation an agent has had. */
export interface Earlier extends Conversation {
  /** What it is called. When nobody has called it anything these are its first words. */
  readonly called: string;
  readonly isNamed: boolean;
  /** When something was said in it the last time. */
  readonly at: number;
}

/** The screen of an agent, as somebody sees it who looks for the line to write in. */
export interface Seen {
  /** Row by row. */
  readonly rows: readonly string[];
  /** The same without what is pale: that is a hint, and nobody has written it. */
  readonly written: readonly string[];
  /** The row of the cursor; null when the program hides it. */
  readonly cursor: number | null;
}

/** What the screen of an agent says when it has stopped. */
export type Said =
  /** It asks, and there are answers to choose from: the question, or the command it wants to run. `isOwn` when the agent itself wants to know something, and not its program whether it may do that. */
  | { readonly kind: 'choice'; readonly words: string; readonly isOwn?: true }
  /** Its last answer, paragraph by paragraph. The beginning of a long one has left the screen. */
  | { readonly kind: 'answer'; readonly paragraphs: readonly string[]; readonly isWhole: boolean }
  /** The turn has left no words: somebody has stopped it, or it had nothing to say. */
  | { readonly kind: 'nothing' }
  /** Its service has refused, and its program says so. That stays on the screen: the same words `below` something else are another refusal. */
  | { readonly kind: 'refused'; readonly words: string; readonly below: string }
  /** Somebody has scrolled up, and what it has said last is further down. */
  | { readonly kind: 'scrolled' }
  /** There was no turn. The conversation was only made shorter. */
  | { readonly kind: 'shortened' };

/** Why it is better not to start now, for the person who reads it. */
export interface NotNow {
  readonly refused: string;
}

/** Stands for an agent where its name would take too much room. */
export interface Monogram {
  readonly letters: string;
  /** Cool colours: a warm one means that somebody waits for the person. */
  readonly ground: string;
  readonly ink: string;
}

/** How the model of an agent is chosen, and how it is known which one it is. */
export interface OfModels {
  /** All that its program offers just now; null when it cannot say. For that it may ask its service, and then it takes its time. */
  readonly all: (where: Pick<LaunchPlan, 'ask' | 'env'>) => Promise<readonly Model[] | null>;
  /** What makes its program work with these for one run. The settings of the person stay as they are. */
  readonly start: (works: Works) => Pick<Launch, 'args' | 'env'>;
  /** What it has worked with in this conversation after that time, the last turn first. Null for what nobody has written down. */
  readonly last: (conversation: string, after: number, env: LaunchPlan['env']) => Promise<Worked>;
  /** What the agent works with that calls a tool of Gripterm just now. `about` is what its program has sent along with that. */
  readonly caller: (about: Readonly<Record<string, unknown>>, conversation: string | null, env: LaunchPlan['env']) => Promise<Worked>;
}

/** Everything the program needs to know about one kind of agent. */
export interface Agent {
  /** The short word for files and letters. */
  readonly kind: string;
  /** What a person reads. */
  readonly title: string;
  /** One of our own: the signs of the makers are theirs. Without it the title stands there. */
  readonly mark?: Monogram;
  /** The program to look for on this computer. */
  readonly command: string;
  readonly launch: (plan: LaunchPlan) => Promise<Launch | NotNow>;
  /** Left out when nobody can choose its model at the start. */
  readonly models?: OfModels;
  /** What gives its program the words it is to begin with, behind all other arguments. Left out when it takes none at its start. */
  readonly beginsWith?: (words: string) => readonly string[];
  /** Its commands, without the slash, that change the settings of the person, their account or their rights. No other agent may set it to these. Left out when nobody knows them. */
  readonly guarded?: ReadonlySet<string>;
  /**
   * What tells its program at the start where Gripterm is. Left out when there is no way: then
   * it opens no terminals and answers nobody. `isForbidden` finds the words on its screen with
   * which it has ended because an administrator allows no such thing.
   */
  readonly door?: { readonly args: (door: Door) => readonly string[]; readonly isForbidden?: (seen: Seen) => boolean };
  /**
   * What stands in the line where one writes to it, and nothing when it is empty. Null when
   * that line is not there: it asks something, or shows something else. What it says of its
   * state may be a second old, so its screen is looked at before anything is put there.
   */
  readonly line: (seen: Seen) => string | null;
  /**
   * What it has said last, or what it asks, without what its program writes around that. Null
   * when the end of it is not to be seen: the screen is scrolled up, or something lies over it.
   */
  readonly said: (seen: Seen) => Said | null;
  /**
   * What it does with a line that begins like a command it does not know. Left out when such a one
   * leaves the line like all others. When it is kept back, it stands there still, and these keys
   * make a plain text of it that the agent itself reads. `isText` tells when that is seen: whatever
   * comes sooner a busy one takes for a part of the keys.
   */
  readonly unknown?: { readonly isKeptBack: (seen: Seen, line: string) => boolean; readonly keys: string; readonly isText: (seen: Seen) => boolean };
  /** The commands that its program says it does not know, as far as they stand on its screen, the last one at the end. Nobody has heard these words then, and no turn begins. Left out when its program says nothing of that. */
  readonly refuses?: (seen: Seen) => readonly string[];
  /** How the last words of the person begin that stand in its conversation on the screen; null when none do. Left out when its line has all of a command when it is sent, also of one that was chosen from a list. */
  readonly sent?: (seen: Seen) => string | null;
  /** All of this long text stands in the line, although its program shows there only how long it is. Left out by one that always shows all of it. */
  readonly holds?: (line: string, text: string) => boolean;
  /** The keys that send what stands in that line. The first one is Enter. */
  readonly sends: readonly string[];
  /** The keys that empty that line, or take a part of it away. Left out when there are none. */
  readonly clears?: string;
  /** The last conversations it has had in a folder, and no more than `most`: the newest first, and those alone that its own list shows. Null when it cannot say. */
  readonly earlier?: (where: Pick<LaunchPlan, 'ask' | 'env' | 'folder'>, most: number) => Promise<readonly Earlier[] | null>;
  /** Whether it still has this conversation. Old ones it may have thrown away. Left out when it cannot say. */
  readonly hasConversation?: (id: string, env: LaunchPlan['env']) => boolean;
  /** The folder of the texts it writes for the person outside their projects, plans for example. It may show no more than the end of their names. */
  readonly papers?: (where: Pick<LaunchPlan, 'env' | 'folder'>) => Promise<string>;
  /** A file it keeps for itself: a conversation, or what a command has printed. Nobody works on these, although it names them now and then. */
  readonly isItsOwn?: (file: string, env: LaunchPlan['env']) => boolean;
  /** Where in a repository it puts the copies it makes of it to work in. Such a copy is no other place: it counts as the repository. */
  readonly copies?: string;
}
