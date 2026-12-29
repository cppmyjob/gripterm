import { stat } from 'node:fs/promises';
import { type Address, type Agent, type Desk, NO_PLACES, type News, type Terminal, eachOnce, find, keyOf, sameAddress, samePath, wayTo } from '@gripterm/core';
import type { History, WorkFolder } from '@gripterm/protocol';
import type { Git } from '../git/git';
import { tellHistory } from '../git/history';
import { type Seen, lookAt } from '../git/look';
import { type Known, Repositories } from '../git/repositories';
import type { FullEnv } from '../programs/environment';
import { textBefore } from './before';
import { find as findFiles } from './find';
import { Keepers } from './keepers';
import type { Knows } from './knows';
import type { Reach } from './reach';
import { RecentFiles } from './recent';
import { Trail, type Where } from './trail';

/** Nobody reads a longer list. What is cut is counted. */
const MOST_CHANGED = 2000;

interface World {
  readonly git: Git;
  readonly reach: Reach;
  readonly home: string;
  /** Where programs put what nobody needs tomorrow. */
  readonly temp: string;
  readonly env: FullEnv;
  /** The language of the person, for old files that do not say in which letters they are written. */
  readonly locale: string;
  readonly agents: readonly Agent[];
  readonly desk: () => Desk;
  readonly learn: (terminal: Address, news: News) => void;
  /** Whoever looks at the files of this terminal may want to ask again. */
  readonly stirred: (terminal: Address) => void;
}

type Folder = Pick<WorkFolder, 'keeper' | 'path' | 'trouble' | 'why'>;

/** Its turn is not over. Whoever does not say what it does may be writing too. A command it has left running is not its turn. */
const isWorking = ({ state }: Terminal): boolean => state.kind === 'working' || state.kind === 'unclear';
const foldersOf = ({ folder, places = NO_PLACES }: Terminal): readonly string[] => [folder, ...places.added, ...places.found];
const worksIn = (terminal: Terminal, root: string): boolean => foldersOf(terminal).some((folder) => wayTo(root, folder) !== null);
const meet = (one: Terminal, other: Terminal): boolean => foldersOf(one).some((folder) => worksIn(other, folder)) || foldersOf(other).some((folder) => worksIn(one, folder));

/** Of a repository somebody only looks into nobody sees the commits. */
const showsCommits = ({ why }: Pick<Folder, 'why'>): boolean => why !== 'opened';

const NOTHING: Seen = { head: null, changed: [], nested: [], mine: new Map(), counted: new Map(), history: null };

/** The commits as a page hears them, or why git does not tell them. */
async function historyIn({ history }: Seen, now: number): Promise<{ readonly history: History | null; readonly refused: string | null }> {
  if (history === null) return { history: null, refused: null };
  return 'refused' in history ? { history: null, ...history } : { history: await tellHistory(history, now), refused: null };
}

/** A folder as a page hears of it. */
async function toldOf(folder: Folder, known: Known | undefined, { now, commits }: { readonly now: number; readonly commits: boolean }): Promise<WorkFolder> {
  const seen = known?.seen ?? NOTHING;
  const { head, changed } = seen;
  const { history, refused } = await historyIn(commits && showsCommits(folder) ? seen : NOTHING, now);
  return { ...folder, head, changed: changed.slice(0, MOST_CHANGED).map(({ path: file, mark }) => ({ path: file, mark })), changedInAll: changed.length, history, trouble: folder.trouble ?? known?.trouble ?? refused };
}

/** Where the agents of all terminals work, and on what. */
export class Works {
  public readonly knows: Pick<Knows, 'before' | 'find' | 'work'> = {
    work: async (asked) => await this._work(asked),
    before: async (asked) => await this._world.reach.to(asked.path, async () => await textBefore(asked, { ...this._world, repositories: this._repositories })),
    find: async (asked) => await this._find(asked),
  };

  private readonly _world: World;
  private readonly _repositories: Repositories;
  private readonly _recent = new RecentFiles();
  private readonly _trails = new Map<string, Trail>();
  /** Those whose agents were working when the desk was seen the last time. */
  private _working = new Map<string, Terminal>();

  constructor(world: World) {
    this._world = world;
    this._repositories = new Repositories({
      look: async (root, how) => await lookAt(world.git, root, how),
      works: (root) => world.desk().terminals.some((terminal) => isWorking(terminal) && worksIn(terminal, root)),
    });
  }

  /** What stood on the screen of a terminal that may be the name of a file. */
  public async hear(address: Address, words: readonly string[]): Promise<void> {
    const terminal = find(this._world.desk(), address);
    if (terminal === undefined) return;
    const trail = this._trails.get(keyOf(address)) ?? new Trail();
    this._trails.set(keyOf(address), trail);
    const isNew = await trail.hear(words, async () => await this._where(terminal));
    this._world.learn(address, { kind: 'works-in', folders: trail.projects });
    if (isNew) this._world.stirred(address);
  }

  /** The desk is another one now. An agent that has finished may have changed what others look at too. */
  public changed({ terminals }: Desk): void {
    const working = new Map(terminals.filter(isWorking).map((terminal) => [keyOf(terminal.address), terminal]));
    const finished = [...this._working].filter(([key]) => !working.has(key)).map(([, terminal]) => terminal);
    this._working = working;
    const known = new Set(terminals.map(({ address }) => keyOf(address)));
    for (const key of this._trails.keys()) if (!known.has(key)) this._trails.delete(key);
    for (const one of finished) {
      this._repositories.wantWhere((root) => worksIn(one, root));
      for (const other of terminals) if (!sameAddress(one.address, other.address) && meet(one, other)) this._world.stirred(other.address);
    }
  }

  private async _where({ agent, folder, places = NO_PLACES }: Terminal): Promise<Where> {
    const { home, temp, reach, env } = this._world;
    const keepers = new Keepers(home);
    const chosen = await Promise.all([folder, ...places.added].map(async (one) => (await keepers.above(one))?.path ?? one));
    const known = this._world.agents.find(({ kind }) => kind === agent);
    return { folder, others: eachOnce([...chosen, ...places.found]), chosen, home, temp, reach, copies: known?.copies ?? null, papers: async () => await known?.papers?.({ env, folder }) ?? null };
  }

  /** The folders of a terminal, each as a whole project and once. One that was found and is not there any more is forgotten. */
  private async _foldersOf({ address, folder, places = NO_PLACES }: Terminal, opened: readonly string[]): Promise<readonly Folder[]> {
    const keepers = new Keepers(this._world.home);
    const all = Object.entries({ own: [folder], added: places.added, found: places.found, opened }) as readonly (readonly [Folder['why'], readonly string[]])[];
    const seen = await Promise.all(all.flatMap(([why, paths]) => paths.map(async (one): Promise<Folder | null> => {
      const isThere = await this._world.reach.allows(one) && await stat(one).then((found) => found.isDirectory(), () => false);
      if (isThere) return { ...await keepers.above(one) ?? { path: one, keeper: 'none' }, why, trouble: null };
      if (why === 'found') this._world.learn(address, { kind: 'folder-gone', folder: one });
      return why === 'found' || why === 'opened' ? null : { path: one, keeper: 'none', why, trouble: 'This folder is not there.' };
    })));
    return seen.filter((one) => one !== null).filter((one, place, others) => others.findIndex((other) => samePath(other.path, one.path)) === place);
  }

  private async _find(asked: Parameters<Knows['find']>[0]): ReturnType<Knows['find']> {
    const terminal = find(this._world.desk(), asked.terminal);
    if (terminal === undefined) return { refused: 'This terminal is not here any more.' };
    return { files: await findFiles(asked, await this._where(terminal), this._world.git) };
  }

  private async _work({ terminal: address, anew, touched, opened, commits: wanted }: Parameters<Knows['work']>[0]): ReturnType<Knows['work']> {
    const terminal = find(this._world.desk(), address);
    if (terminal === undefined) return { refused: 'This terminal is not here any more.' };
    const commits = wanted === true;
    const folders = await this._foldersOf(terminal, opened);
    const roots = folders.filter(({ keeper }) => keeper === 'git').map((folder) => folder.path);
    if (anew) for (const root of roots) this._repositories.want(root);
    // The nearest one around it: one repository may lie in another.
    const [near] = roots.filter((root) => touched !== null && wayTo(root, touched) !== null).sort((one, other) => other.length - one.length);
    if (near !== undefined) await this._repositories.lookNow(near);
    const waits = (await Promise.all(folders.filter(({ path: root }) => roots.includes(root)).map(async (folder) => await this._repositories.look(folder.path, commits && showsCommits(folder))))).filter((wait) => wait !== null);
    const known = new Map(roots.map((root) => [root, this._repositories.of(root)]));
    const now = Date.now();
    return {
      folders: await Promise.all(folders.map(async (folder) => await toldOf(folder, known.get(folder.path), { now, commits }))),
      recent: await this._recent.of([...known.values()].map(({ seen }) => seen).filter((seen) => seen !== null), this._trails.get(keyOf(address))?.files ?? [], now),
      again: waits.length === 0 ? null : Math.min(...waits),
    };
  }
}
