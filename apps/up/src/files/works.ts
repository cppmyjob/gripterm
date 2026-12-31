import { stat } from 'node:fs/promises';
import path from 'node:path';
import { type Address, type Agent, type Desk, NO_PLACES, type News, type Terminal, eachOnce, find, findLeaving, keyOf, sameAddress, samePath, wayTo } from '@gripterm/core';
import type { History, WorkFolder } from '@gripterm/protocol';
import { AboutServers } from '../git/about-servers';
import type { Git } from '../git/git';
import { tellHistory } from '../git/history';
import { type Seen, lookAt } from '../git/look';
import { type Known, Repositories } from '../git/repositories';
import type { FullEnv } from '../programs/environment';
import type { Tortoises } from '../system/windows/tortoise';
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
  readonly tortoises: Pick<Tortoises, 'nameFor'>;
}

type Folder = Pick<WorkFolder, 'keeper' | 'news' | 'path' | 'trouble' | 'why'>;

/** It may be writing. Whoever does not say what it does may do that too. */
const isWorking = ({ state }: Terminal): boolean => state.kind === 'working' || state.kind === 'unclear';
/** Its turn is not over: one that waits for the person goes on with the files it has read. A command it has left running is not its turn. */
const isInItsTurn = (terminal: Terminal): boolean => isWorking(terminal) || terminal.state.kind === 'waiting';
const foldersOf = ({ folder, places = NO_PLACES }: Terminal): readonly string[] => [folder, ...places.added, ...places.found];
const worksIn = (terminal: Terminal, root: string): boolean => foldersOf(terminal).some((folder) => wayTo(root, folder) !== null);
/** It was opened in a folder around it, and may work anywhere in there. */
const isAround = (terminal: Terminal, root: string): boolean => foldersOf(terminal).some((folder) => wayTo(folder, root) !== null);
const meet = (one: Terminal, other: Terminal): boolean => foldersOf(one).some((folder) => worksIn(other, folder)) || foldersOf(other).some((folder) => worksIn(one, folder));

/** Of a repository somebody only looks into nobody sees the commits. */
const showsCommits = ({ why }: Pick<Folder, 'why'>): boolean => why !== 'opened';

const NOTHING: Seen = { head: null, changed: [], nested: [], mine: new Map(), counted: new Map(), history: null };

/** Git has not told yet, or refuses to. */
const unseen = (trouble: string | null): Seen | null => (trouble === null ? NOTHING : null);

/** The commits as a page hears them, or why git does not tell them. A list that was made before the last commit does not show it, and Push would send it unseen. */
async function historyIn({ head, history }: Seen, now: number, about: AboutServers): Promise<{ readonly history: History | null; readonly refused: string | null }> {
  if (history !== null && 'refused' in history) return { history: null, ...history };
  return { history: history?.head === head ? await tellHistory(history, now, about) : null, refused: null };
}

/** A folder as a page hears of it. */
async function toldOf(folder: Omit<WorkFolder, 'changed' | 'changedInAll' | 'head' | 'history'>, known: Known | undefined, { now, commits, about }: { readonly now: number; readonly commits: boolean; readonly about: AboutServers }): Promise<WorkFolder> {
  const seen = known?.seen ?? NOTHING;
  const { head, changed } = seen;
  const { history, refused } = await historyIn(commits && showsCommits(folder) ? seen : NOTHING, now, about);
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
  private readonly _about = new Map<string, AboutServers>();
  private readonly _recent = new RecentFiles();
  private readonly _trails = new Map<string, Trail>();
  /** Those whose agents were working when the desk was seen the last time. */
  private _working = new Map<string, Terminal>();

  constructor(world: World) {
    this._world = world;
    this._repositories = new Repositories({
      look: async (root, how) => await lookAt(world.git, root, { ...how, about: this.about(root) }),
      works: (root) => this._world.desk().terminals.some((terminal) => isWorking(terminal) && this._isAt(terminal, root)),
    });
  }

  /** The turn of an agent is not over there, or may not be. */
  public isBusy(root: string): boolean {
    return this._world.desk().terminals.some((terminal) => isInItsTurn(terminal) && (worksIn(terminal, root) || isAround(terminal, root)));
  }

  /** Something has gone from there to a server, or has come. Whoever looks next sees it. */
  public over(root: string): void {
    this._repositories.wantNow(root);
  }

  /** What is known about the servers of a repository besides what git says. */
  public about(root: string): AboutServers {
    const about = this._about.get(root.toLowerCase()) ?? new AboutServers();
    this._about.set(root.toLowerCase(), about);
    return about;
  }

  /** What stood on the screen of a terminal that may be the name of a file. */
  public async hear(address: Address, words: readonly string[]): Promise<void> {
    const terminal = find(this._world.desk(), address) ?? findLeaving(this._world.desk(), address)?.terminal;
    if (terminal === undefined) return;
    const trail = this._trails.get(keyOf(address)) ?? new Trail();
    this._trails.set(keyOf(address), trail);
    const isNew = await trail.hear(words, async () => await this._where(terminal));
    this._world.learn(address, { kind: 'works-in', folders: trail.projects });
    if (isNew) this._world.stirred(address);
  }

  /** The desk is another one now. An agent that has finished may have changed what others look at too. */
  public changed({ terminals, leaving = [] }: Desk): void {
    const working = new Map(terminals.filter(isWorking).map((terminal) => [keyOf(terminal.address), terminal]));
    const finished = [...this._working].filter(([key]) => !working.has(key)).map(([, terminal]) => terminal);
    this._working = working;
    // One that is leaving may come back, and then it has the files it had.
    const known = new Set([...terminals, ...leaving.map(({ terminal }) => terminal)].map(({ address }) => keyOf(address)));
    for (const key of this._trails.keys()) if (!known.has(key)) this._trails.delete(key);
    for (const one of finished) {
      this._repositories.wantWhere((root) => this._isAt(one, root));
      for (const other of terminals) if (!sameAddress(one.address, other.address) && meet(one, other)) this._world.stirred(other.address);
    }
  }

  /** It works there, or in a copy it has made for itself. */
  private _isAt(terminal: Terminal, root: string): boolean {
    return worksIn(terminal, root) || this._copiesOf(terminal.address).some((copy) => samePath(copy, root));
  }

  private _copiesOf(address: Address): readonly string[] {
    return this._trails.get(keyOf(address))?.copies ?? [];
  }

  private async _where({ agent, folder, places = NO_PLACES }: Terminal): Promise<Where> {
    const { home, temp, reach, env } = this._world;
    const keepers = new Keepers(home);
    const chosen = await Promise.all([folder, ...places.added].map(async (one) => (await keepers.above(one))?.path ?? one));
    const known = this._world.agents.find(({ kind }) => kind === agent);
    return { folder, others: eachOnce([...chosen, ...places.found]), beside: path.dirname(chosen[0] ?? folder), chosen, home, temp, reach, isItsOwn: (file) => known?.isItsOwn?.(file, env) === true, copies: known?.copies ?? null, papers: async () => await known?.papers?.({ env, folder }) ?? null };
  }

  /** The folders of a terminal, each as a whole project and once. One that was found and is not there any more is forgotten. */
  private async _foldersOf({ address, folder, places = NO_PLACES }: Terminal, opened: readonly string[]): Promise<readonly Folder[]> {
    const keepers = new Keepers(this._world.home);
    const all = Object.entries({ own: [folder], added: places.added, found: places.found, opened }) as readonly (readonly [Folder['why'], readonly string[]])[];
    const trail = this._trails.get(keyOf(address));
    const newsOf = (one: string): Pick<Folder, 'news'> => (places.unseen?.some((other) => samePath(other, one)) === true ? { news: trail?.broughtBy(one) ?? '' } : {});
    const seen = await Promise.all(all.flatMap(([why, paths]) => paths.map(async (one): Promise<Folder | null> => {
      const isThere = await this._world.reach.allows(one) && await stat(one).then((found) => found.isDirectory(), () => false);
      if (isThere) return { ...await keepers.above(one) ?? { path: one, keeper: 'none' }, why, trouble: null, ...newsOf(one) };
      if (why === 'found') this._world.learn(address, { kind: 'folder-gone', folder: one });
      return why === 'found' || why === 'opened' ? null : { path: one, keeper: 'none', why, trouble: 'This folder is not there.' };
    })));
    return seen.filter((one) => one !== null).filter((one, place, others) => others.findIndex((other) => samePath(other.path, one.path)) === place);
  }

  private async _toolFor({ keeper }: Folder): Promise<string | null> {
    return keeper === 'none' ? null : await this._world.tortoises.nameFor(keeper);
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
    // What is changed in a copy the agent has made for itself is its work too. That is no other place, so nothing else is told of it.
    const copies = this._copiesOf(address).filter((copy) => !roots.some((root) => samePath(root, copy)));
    if (anew) for (const root of [...roots, ...copies]) this._repositories.want(root);
    // The nearest one around it: one repository may lie in another.
    const [near] = [...roots, ...copies].filter((root) => touched !== null && wayTo(root, touched) !== null).sort((one, other) => other.length - one.length);
    if (near !== undefined) await this._repositories.lookNow(near, commits && folders.some((folder) => folder.path === near && showsCommits(folder)));
    const looks = [...folders.filter(({ path: root }) => roots.includes(root)).map((folder) => ({ root: folder.path, commits: commits && showsCommits(folder) })), ...copies.map((root) => ({ root, commits: false }))];
    const waits = (await Promise.all(looks.map(async (look) => await this._repositories.look(look.root, look.commits)))).filter((wait) => wait !== null);
    const known = new Map(looks.map(({ root }) => [root, this._repositories.of(root)]));
    const now = Date.now();
    return {
      folders: await Promise.all(folders.map(async (folder) => await toldOf({ ...folder, tool: await this._toolFor(folder) }, known.get(folder.path), { now, commits, about: this.about(folder.path) }))),
      // One that git has not told about yet has nothing to show: a file of it that is named would be there for a moment.
      recent: await this._recent.of([...known].map(([root, { seen, trouble }]) => ({ root, seen: seen === null ? unseen(trouble) : { ...seen, ...copies.includes(root) ? { mine: NOTHING.mine } : {} } })), this._trails.get(keyOf(address))?.files ?? [], now),
      again: waits.length === 0 ? null : Math.min(...waits),
    };
  }
}
