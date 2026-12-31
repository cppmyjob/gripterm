import type { NotNow } from '@gripterm/core';
import type { FolderChoice, Question } from '@gripterm/protocol';
import type { FullEnv } from '../programs/environment';

type Env = Readonly<Record<string, string | undefined>>;

/** A program this one has started, out of sight. */
export interface Started {
  readonly pid: number;
  /** By the clock, a moment before it was started. */
  readonly since: number;
  /** When it has ended; null while it runs. What it has started may go on without it. */
  readonly endedAt: number | null;
}

/** A program that gets git to a server and may ask the person. */
export interface Login {
  readonly program: string;
  /** Asks the person in a window, for a program that could only ask in a console. */
  readonly asks: string;
}

/** Which of the two: one for git, one for Subversion. */
export type Keeper = 'git' | 'svn';

/** Another program of the person that shows the state of a repository and may log in for git. */
export interface Tortoises {
  /** Its name, when it is there. */
  readonly nameFor: (keeper: Keeper) => Promise<string | null>;
  readonly open: (keeper: Keeper, folder: string) => Promise<NotNow | object>;
  /** Null when there is none that logs in. */
  readonly login: () => Promise<Login | null>;
}

/** Whoever opens a file or a page of the web in another program of the person. */
export interface Elsewhere {
  readonly open: (wanted: Omit<Question<'elsewhere'>, 'kind'>) => Promise<NotNow | object>;
}

/** Where a person chooses a folder of this computer. One at a time: whoever asks again wants the new one. */
export interface Folders {
  readonly ask: (near: string) => Promise<FolderChoice>;
  readonly close: () => void;
}

/** What puts Gripterm among the programs a person can click. */
export interface Shortcut {
  readonly env: FullEnv;
  /** Where new terminals start. */
  readonly folder: string;
  /** Where this copy of Gripterm lies. */
  readonly program: string;
  readonly say: (line: string) => void;
}

/**
 * All that Gripterm needs of the system it runs on. Each system says it in a folder of its own
 * beside this file. Which one it is gets decided once, in `here.ts`, and nobody else asks.
 */
export interface System {
  /** The program that draws the window; null when the person has none that can. */
  readonly findBrowser: (env: Env, exists?: (file: string) => boolean) => string | null;
  /** Some browser has its window open with this folder. */
  readonly holdsProfile: (folder: string) => boolean;

  /** Where programs keep their things. */
  readonly dataFolder: (env: Env, home: string) => string;
  /** Under this name the one program that works on a folder can be found. The system frees it when that is gone, however it went. */
  readonly meetingPoint: (folder: string) => string;

  /** Two names in an environment that differ only in their case are the same one. */
  readonly anyCase: boolean;
  /** What may stand behind the name of a program that somebody can start. */
  readonly endings: (env: Env) => readonly string[];
  /** Ends a program with everything it has started, and nobody else. Answers with their numbers. */
  readonly endTree: (program: Started, env: FullEnv) => Promise<readonly number[]>;
  /** What is typed, as the console of one terminal has to get it. */
  readonly newKeys: () => { readonly from: (text: string) => string };
  /** The console draws in its own way, by the number of its build; null when there is nothing to know about it. */
  readonly consoleBuild: () => number | null;
  /** A terminal runs in this copy of the program, whichever data folder its window has. */
  readonly runsTerminals: (program: string) => boolean;

  /** Whether this program looks at a path at all. A folder the person has `chosen` may lie where nobody looks by himself. */
  readonly mayLookAt: (file: string, chosen: readonly string[]) => boolean;
  /** The disk that has to answer before anything on it is looked at; null when there is nobody to wait for. */
  readonly diskOf: (file: string) => string | null;
  /** It says by itself where the path begins, wherever a program is started. */
  readonly isWhole: (folder: string) => boolean;
  /** A path as another program has written it, in the way of this system. */
  readonly asWritten: (words: string) => string;
  /** With this nobody else can open a file meanwhile. 0 where there is no such thing. */
  readonly openAlone: number;
  readonly says: {
    /** Why something cannot be called so. */
    readonly wrongName: string;
    readonly mayNotOpen: string;
  };
  /** Moves a file or a folder to where the person can take it back from, and never destroys it. Null when it is done. */
  readonly recycle: (file: string, env: FullEnv) => Promise<NotNow | null>;
  /** Gives a file or a folder another path, and writes over nothing. Null when it is done. */
  readonly moveTo: (from: string, to: string, env: FullEnv) => Promise<NotNow | null>;

  /** Says something to a person who has no console before them. It is over when they have read it. */
  readonly showMessage: (says: string, env: FullEnv) => Promise<void>;
  readonly folders: (env: FullEnv, icon: string) => Folders;
  readonly elsewhere: (env: FullEnv) => Elsewhere;
  readonly tortoises: (env: FullEnv) => Tortoises;
  /** Answers with the code for the system. */
  readonly shortcut: (wanted: Shortcut) => Promise<number>;
}
