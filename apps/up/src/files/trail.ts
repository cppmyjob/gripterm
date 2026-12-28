import path from 'node:path';
import { samePath, wayTo } from '@gripterm/core';
import { Keepers } from './keepers';
import { type Around, fileNamed } from './named-files';

/** Enough for what somebody has worked on in a day. */
const MOST_FILES = 400;
/** A name may be there before its file: an agent asks first whether it may make it. Most of those that are never found are no names at all. */
const TRY_AGAIN = { everyMs: 5000, forMs: 120_000, most: 50 };

/** A terminal at this moment, as far as the names in it go. */
export interface Where extends Around {
  /** Those of the others the person has chosen: the folder of the terminal and what they have added, each as a whole project. */
  readonly chosen: readonly string[];
  /** Where programs put what nobody needs tomorrow. */
  readonly temp: string;
  /** Where in a repository the agent puts its own copies of it. */
  readonly copies: string | null;
}

/** Windows does not tell large letters from small ones, and an agent may write a path either way. */
const keyOf = (file: string): string => file.toLowerCase();
const isIn = (folder: string, file: string): boolean => wayTo(folder, file) !== null;

/** Puts it to the end, also when it was there already. */
function putLast(all: Map<string, string>, file: string): void {
  all.delete(keyOf(file));
  all.set(keyOf(file), file);
}

/** The repository a file belongs to. A copy an agent has made of one inside of it counts as that one. */
async function projectOf(file: string, { copies }: Where, keepers: Keepers): Promise<string | null> {
  const found = (await keepers.above(path.dirname(file)))?.path ?? null;
  if (found === null || copies === null) return found;
  const around = copies.split('/').reduce((folder) => path.dirname(folder), path.dirname(found));
  return samePath(path.join(around, copies), path.dirname(found)) ? await projectOf(path.join(around, copies), { copies: null } as Where, keepers) : found;
}

/**
 * What the agent of one terminal has named: the files that are there, and the projects they
 * lie in. The folder of the terminal says little about that: a person has several projects
 * side by side, or a terminal in one and the agent in another.
 *
 * All of it stays in this process.
 */
export class Trail {
  /** In the order they were named the last time. */
  private readonly _files = new Map<string, string>();
  private readonly _projects = new Map<string, string>();
  /** Names of files nobody has found yet, and since when. */
  private readonly _open = new Map<string, number>();
  private _triedAt = 0;
  /** What was on the screen the last time. It is there again and again, and only what is new counts. */
  private _before: ReadonlySet<string> = new Set();
  private _busy: Promise<unknown> = Promise.resolve();

  /** The last one named comes first. */
  public get files(): readonly string[] {
    return [...this._files.values()].reverse();
  }

  /** Beside the folder of the terminal. The last one named comes first. */
  public get projects(): readonly string[] {
    return [...this._projects.values()].reverse();
  }

  /** Takes what may be names of files, in the order they are read. Tells whether one of them was a file nobody had named before. */
  public async hear(words: readonly string[], where: () => Promise<Where>): Promise<boolean> {
    const heard = this._busy.then(async () => await this._hear(words, where));
    this._busy = heard.catch(() => undefined);
    return await heard;
  }

  private async _hear(words: readonly string[], where: () => Promise<Where>): Promise<boolean> {
    const now = Date.now();
    const fresh = [...new Set(words)].filter((word) => !this._before.has(word));
    this._before = new Set(words);
    const again = now - this._triedAt >= TRY_AGAIN.everyMs ? [...this._open.keys()] : [];
    if (again.length > 0) this._triedAt = now;
    const all = [...new Set([...again, ...fresh])];
    if (all.length === 0) return false;
    const around = await where();
    const keepers = new Keepers(around.home);
    const found = await Promise.all(all.map(async (word) => ({ word, file: await fileNamed(word, around) })));
    let isNew = false;
    for (const { word, file } of found) {
      if (file === null) this._wait(word, now);
      else if (await this._take(word, file, { around, keepers })) isNew = true;
    }
    for (const word of [...this._open].filter(([, since], place) => now - since > TRY_AGAIN.forMs || place < this._open.size - TRY_AGAIN.most).map(([old]) => old)) this._open.delete(word);
    return isNew;
  }

  private _wait(word: string, now: number): void {
    if (this._open.size === 0) this._triedAt = now;
    if (!this._open.has(word)) this._open.set(word, now);
  }

  private async _take(word: string, file: string, { around, keepers }: { readonly around: Where; readonly keepers: Keepers }): Promise<boolean> {
    this._open.delete(word);
    // What an agent tries out among the temporary things is not its work, unless the person has chosen a folder there.
    if (isIn(around.temp, file) && !around.chosen.some((folder) => isIn(folder, file))) return false;
    const isNew = !this._files.has(keyOf(file));
    putLast(this._files, file);
    for (const [oldest] of [...this._files].slice(0, Math.max(0, this._files.size - MOST_FILES))) this._files.delete(oldest);
    const project = await projectOf(file, around, keepers);
    // Everything somebody has lies in their home, so a file there makes no project of it. And that of the terminal is known.
    if (project !== null && ![around.home, ...around.chosen].some((folder) => samePath(folder, project))) putLast(this._projects, project);
    return isNew;
  }
}
