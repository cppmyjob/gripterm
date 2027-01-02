import type { NotNow } from '@gripterm/core';
import type { FolderChoice, Question, SystemName } from '@gripterm/protocol';
import type { FullEnv } from '../programs/environment';
import type { AppWindow } from '../window/window-keeper';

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
  /** For a new terminal, or for a file that is to go there. */
  readonly ask: (near: string, isForAFile?: boolean) => Promise<FolderChoice>;
  readonly close: () => void;
}

/** What it takes to open the window. */
export interface BrowserStart {
  readonly browser: string;
  readonly args: readonly string[];
  readonly env: Env | undefined;
  /** Its own folder. */
  readonly folder: string;
  /** Of our page. */
  readonly address: string;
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
  readonly name: SystemName;
  /** The program that draws the window; null when the person has none that can. */
  readonly findBrowser: (env: Env, exists?: (file: string) => boolean) => string | null;
  /** Opens the window. Its end is told with 0 when the person has closed it, and with something else when the browser has fallen. */
  readonly startBrowser: (start: BrowserStart) => AppWindow;
  /** Some browser has its window open with this folder. */
  readonly holdsProfile: (folder: string) => boolean;
  /** Brings the window that this program draws before all others, when the person has just started ours. Says whether it stands there now. */
  readonly toFront: (program: number, env: FullEnv) => Promise<boolean>;

  /** Where programs keep their things. */
  readonly dataFolder: (env: Env, home: string) => string;
  /** The one program that works on a folder takes it for itself, and gets back how to leave it; null when another one has it. The system frees it when that is gone, however it went. */
  readonly takePlace: (folder: string) => (() => void) | null;
  /** Under this name others find that program. Where the system lets only one listen there nobody has to take the folder first. */
  readonly meetingPoint: (folder: string) => string;

  /** Two names in an environment that differ only in their case are the same one. */
  readonly anyCase: boolean;
  /** The environment of a person who has clicked the program and has no console. Where nothing is missing in it this is the same one and no copy: Windows finds a name in that whatever its case is. */
  readonly environment: (env: Env) => Promise<Env>;
  /** Whether that file is a git, and not only a door to one that is not there. */
  readonly isRealGit: (file: string, env: FullEnv) => Promise<boolean>;
  /** What may stand behind the name of a program that somebody can start. */
  readonly endings: (env: Env) => readonly string[];
  /** A program that may have to be ended gets a group of its own, by which all it starts is found again. */
  readonly ownGroup: boolean;
  /** Ends a program with everything it has started, and nobody else. Answers with their numbers. */
  readonly endTree: (program: Started, env: FullEnv) => Promise<readonly number[]>;
  /** What is typed, as the console of one terminal has to get it. */
  readonly newKeys: () => { readonly from: (text: string) => string };
  /** The longest it takes until everybody in a terminal has gone, when it is closed. */
  readonly leavesWithinMs: number;
  /** The console draws in its own way, by the number of its build; null when there is nothing to know about it. */
  readonly consoleBuild: () => number | null;
  /** A terminal runs in this copy of the program, whichever data folder its window has. */
  readonly runsTerminals: (program: string) => boolean;

  /** Whether this program looks at a path at all. A folder the person has `chosen` may lie where nobody looks by himself. */
  readonly mayLookAt: (file: string, chosen: readonly string[]) => boolean;
  /** The one name of a folder, whichever way somebody has come to it. An agent knows no other. */
  readonly oneName: (folder: string) => string;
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
    /** What the command for a shortcut does. */
    readonly shortcut: string;
    /** That there is no git, and what brings one. */
    readonly noGit: string;
    /** What stands before a command that needs the rights of the administrator; null where nobody types that. */
    readonly asAdministrator: string | null;
    /** How somebody types the command of npm. */
    readonly npm: string;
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
