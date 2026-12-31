import path from 'node:path';
import type { NotNow } from '@gripterm/core';
import { ask } from '../../programs/ask';
import type { FullEnv } from '../../programs/environment';
import { starter } from './elsewhere';

/** Which of the two: one for git, one for Subversion. */
type Keeper = 'git' | 'svn';
/** Where Windows has written down what the person has: a key and the name of a value. */
type Place = readonly [key: string, name: string];

const PROGRAMS: Readonly<Record<Keeper, { readonly name: string; readonly place: Place; readonly shows: string }>> = {
  git: { name: 'TortoiseGit', place: ['HKLM\\SOFTWARE\\TortoiseGit', 'ProcPath'], shows: 'log' },
  svn: { name: 'TortoiseSVN', place: ['HKLM\\SOFTWARE\\TortoiseSVN', 'ProcPath'], shows: 'repostatus' },
};
/** By which program TortoiseGit gets to a server. The person has chosen it when they installed it. */
const LOGIN: Place = ['HKCU\\Software\\TortoiseGit', 'SSH'];
const ITS_OWN = 'TortoiseGitPlink.exe';
const ASKS = 'SshAskPass.exe';
const A_VALUE = /^ +\S.*? {4}REG_SZ {4}(\S.*)$/mu;
const LONGEST_MS = 5000;
/** Windows may have been too busy to answer, or the person has installed one of them since. */
const AGAIN_AFTER_MS = 60_000;

/** How TortoiseGit gets to a server. */
export interface Login {
  readonly program: string;
  /** Asks the person in a window, for a program that could only ask in a console. */
  readonly asks: string;
}

/** Reads a value as Windows has written it down; null when it has not. Its program prints in the letters of the console, and the usual ones have no place for a name in others. */
export const registryOf = (env: FullEnv) => async ([key, name]: Place): Promise<string | null> => {
  const folder = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
  const said = await ask({ file: path.join(folder, 'cmd.exe'), args: ['/d', '/s', '/c', `"chcp 65001 >nul & reg query "${key}" /v "${name}""`], folder, env, asWritten: true }, LONGEST_MS);
  return A_VALUE.exec(said ?? '')?.[1]?.trimEnd() ?? null;
};

/** TortoiseGit and TortoiseSVN, when the person has them. Windows is asked once, and after a while again for what it did not have. */
export class Tortoises {
  private readonly _start: ReturnType<typeof starter>;
  private readonly _read: (place: Place) => Promise<string | null>;
  private readonly _known = new Map<Place, Promise<string | null>>();

  constructor(env: FullEnv, read = registryOf(env), start = starter(env)) {
    this._read = read;
    this._start = start;
  }

  /** Its name, when it is there. */
  public async nameFor(keeper: Keeper): Promise<string | null> {
    const { name, place } = PROGRAMS[keeper];
    return await this._valueOf(place) === null ? null : name;
  }

  /** Shows the log of a repository, or what has changed in a folder of Subversion. */
  public async open(keeper: Keeper, folder: string): Promise<NotNow | object> {
    const { name, place, shows } = PROGRAMS[keeper];
    const program = await this._valueOf(place);
    if (program === null) return { refused: `${name} is not on this computer.` };
    const why = await this._start(program, [`/command:${shows}`, `/path:"${folder}"`], true);
    return why === null ? {} : { refused: why };
  }

  /** Null without TortoiseGit. */
  public async login(): Promise<Login | null> {
    const program = await this._valueOf(PROGRAMS.git.place);
    if (program === null) return null;
    const folder = path.win32.dirname(program);
    return { program: await this._valueOf(LOGIN) ?? path.win32.join(folder, ITS_OWN), asks: path.win32.join(folder, ASKS) };
  }

  private async _valueOf(place: Place): Promise<string | null> {
    const known = this._known.get(place);
    if (known !== undefined) return await known;
    const asked = this._read(place);
    this._known.set(place, asked);
    const value = await asked;
    if (value === null) setTimeout(() => { this._known.delete(place); }, AGAIN_AFTER_MS).unref();
    return value;
  }
}
