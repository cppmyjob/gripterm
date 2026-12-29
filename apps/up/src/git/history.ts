import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { NotNow } from '@gripterm/core';
import type { Commits, History, ServerBranch } from '@gripterm/protocol';
import { AboutServers } from './about-servers';
import type { Git } from './git';
import { COMMIT_FORMAT, type KnownCommit, commitsIn } from './read-log';
import { follows, serversFor, settingsIn } from './servers';

/** Whoever sends something wants to see all of it, so of that the list is long. Of the rest nobody reads that far. */
const MOST = { unsent: 500, coming: 100, sent: 30 };
const SECOND = 1000;
/** The settings that say where a branch belongs, and those that turn an address into another one. */
const ABOUT_SERVERS = String.raw`^(branch|remote)\.|\.insteadof$`;
const REWRITES = '.insteadof';
const ON_SERVERS = 'refs/remotes/';
/** Which branch of a server is the usual one. It is no branch of its own, and may go on to show one that is gone. */
const THE_USUAL_ONE = '*/HEAD';
/** In a second folder of a repository `.git` is a file, and says where its own things lie. */
const LIES_IN = /^gitdir: (.+)$/mu;
const NAMED_AFTER_A_FETCH = /\tbranch '(.+)' of (.+)$/u;

interface Some {
  readonly commits: readonly KnownCommit[];
  readonly inAll: number;
}

/** The branch of a server that has the name of ours. */
interface Side {
  readonly server: string;
  /** What git calls it here. */
  readonly name: string;
  readonly isThere: boolean | null;
  /** The commit it stands at. Null when it is not there, and when nobody knows. */
  readonly head: string | null;
  /** Of the server, without what git leaves out when it writes it down. */
  readonly address: string;
  /** When that branch has moved here the last time. */
  readonly movedAt: number | null;
}

/** The commits of a repository, as they were found the last time. */
export interface KnownHistory extends Omit<History, 'coming' | 'pull' | 'push' | 'sent' | 'unsent'> {
  /** The newest commit that was there then. */
  readonly head: string | null;
  /** Everything it goes by. As long as git says the same there is nothing to count again. */
  readonly from: string;
  readonly push: Side | null;
  readonly pull: Side | null;
  readonly unsent: Some;
  readonly coming: Some;
  readonly sent: readonly KnownCommit[];
  /** Where git writes down what a server has said. */
  readonly fetched: string;
}

/** Git does not say one of the things, so nobody can tell anything about the whole. */
class Refused extends Error {}

const linesIn = (printed: string): readonly string[] => printed.split('\n').filter((line) => line !== '');
/** A password in an address is not written down, and neither is its usual ending. */
const plainAddress = (address: string): string => address.trim().replace(/^\w+:\/\//u, '').replace(/^[^@/]*@/u, '').replace(/\/+$/u, '').replace(/\.git$/u, '');

/** The same place may be written in two ways: `git@example.com:shop.git` and `https://example.com/shop`. */
const placeOf = (address: string): string => plainAddress(address).replace(/^([^/:]+):(?:\d+\/)?\/*/u, '$1/').toLowerCase();
/** Whether what is sent there arrives where git looks when it fetches. A server may have other addresses to send to, or several. */
function isOnePlace(server: string, settings: ReadonlyMap<string, readonly string[]>): boolean {
  const from = settings.get(`remote.${server}.url`) ?? [];
  const to = settings.get(`remote.${server}.pushurl`) ?? from;
  return to.length === 1 && placeOf(to[0] ?? '') === placeOf(from[0] ?? '');
}

/** Where git has seen the branches of servers, by their names here. */
export const ASKS_FOR_BRANCHES = ['for-each-ref', '--format=%(objectname) %(refname)'];
export const branchesIn = (printed: string): ReadonlyMap<string, string> => new Map(linesIn(printed).map((line) => { const [id = '', name = ''] = line.split(' '); return [name, id]; }));
/** What a branch is not compared with: those that a server does not have any more, while git goes on to show where they were. What only they hold lies nowhere. */
export const withoutGone = (known: ReadonlyMap<string, string>, about: AboutServers): readonly string[] => [THE_USUAL_ONE, ...[...known].filter(([name, id]) => about.isMissing(name, id)).map(([name]) => name.slice(ON_SERVERS.length))].map((name) => `--exclude=${name}`);

/** Counts the commits of one repository. */
class Count {
  private readonly _git: Git;
  private readonly _root: string;

  constructor(git: Git, root: string) {
    this._git = git;
    this._root = root;
  }

  public async ask(args: readonly string[], text = ''): Promise<string> {
    const printed = await this._git.text(this._root, args, { text });
    if (typeof printed !== 'string') throw new Refused(printed.refused);
    return printed;
  }

  /** For what git refuses when there is simply nothing. */
  public async askIfAny(args: readonly string[]): Promise<string> {
    const printed = await this._git.text(this._root, args);
    return typeof printed === 'string' ? printed : '';
  }

  /** The newest of these commits, and how many there are. They are counted only when there are more than anybody reads: every question starts a program. */
  public async some(range: readonly string[], most: number): Promise<Some> {
    const commits = await this._newest(range, most + 1);
    return { commits: commits.slice(0, most), inAll: commits.length <= most ? commits.length : Number(await this.ask(['rev-list', '--count', ...range, '--'])) };
  }

  /** The newest of all that these commits stand on, and themselves. There may be very many of them. */
  public async from(ids: readonly string[], most: number): Promise<readonly KnownCommit[]> {
    return ids.length === 0 ? [] : await this._newest(['--stdin'], most, ids.join('\n'));
  }

  /** How many commits lie between ours and what a server has, and the ones where that begins. */
  public async edge(range: readonly string[]): Promise<{ readonly inAll: number; readonly known: readonly string[] }> {
    const lines = linesIn(await this.ask(['rev-list', '--boundary', ...range, '--']));
    const known = lines.filter((id) => id.startsWith('-')).map((id) => id.slice(1));
    return { inAll: lines.length - known.length, known };
  }

  /** What is written down about a branch that lies there. An address may be another one for git than it is in the settings. */
  public async side(server: string, { name, head }: { readonly name: string; readonly head: string }, settings: ReadonlyMap<string, readonly string[]>): Promise<Side> {
    const written = [...settings.keys()].some((key) => key.endsWith(REWRITES)) ? undefined : settings.get(`remote.${server}.url`)?.[0];
    const [address, moved] = await Promise.all([written ?? this.ask(['remote', 'get-url', server]), this.ask(['log', '-g', '-1', '--format=%gd', '--date=unix', name, '--'])]);
    const [, time] = /@\{(\d+)\}/u.exec(moved) ?? [];
    return { server, name, isThere: true, head, address: plainAddress(address), movedAt: time === undefined ? null : Number(time) * SECOND };
  }

  /** A repository may want its commits to be printed in other letters. */
  private async _newest(range: readonly string[], most: number, text = ''): Promise<readonly KnownCommit[]> {
    return commitsIn(await this.ask(['log', '-z', '--encoding=UTF-8', COMMIT_FORMAT, `--max-count=${most}`, ...range, '--'], text));
  }
}

async function fetchedIn(root: string): Promise<string> {
  const beside = path.join(root, '.git');
  const [, place] = LIES_IN.exec(await readFile(beside, 'utf8').catch(() => '')) ?? [];
  return path.join(place === undefined ? beside : path.resolve(root, place.trim()), 'FETCH_HEAD');
}

interface Here {
  readonly branch: string | null;
  readonly head: string | null;
}

interface Lies extends Pick<KnownHistory, 'pull' | 'push' | 'servers'> {
  readonly without: readonly string[];
}

/** What a branch is compared with to see what is not sent. One that is not known to its server is compared with everything this one has, and one that goes to an address with every server. */
function sentTo({ push, servers, without }: Lies): readonly string[] {
  if (push === null || !servers.includes(push.server)) return [...without, '--remotes'];
  return push.isThere === true ? [push.name] : [...without, `--remotes=${push.server}`];
}

/** The commits that are not sent, those that come, and the rest. */
async function groupsOf(all: Count, { head }: Here, lies: Lies): Promise<Pick<KnownHistory, 'coming' | 'elsewhere' | 'sent' | 'unsent'>> {
  const { pull, servers, without } = lies;
  const nothing: Some = { commits: [], inAll: 0 };
  const comes = pull?.isThere === true ? all.some([pull.name, ...head === null ? [] : ['--not', head]], MOST.coming) : nothing;
  if (head === null) return { unsent: nothing, elsewhere: 0, coming: await comes, sent: [] };
  const ours = [head, '--not', ...sentTo(lies)];
  const [coming, edge] = await Promise.all([comes, all.edge(ours)]);
  const unsent = edge.inAll === 0 ? nothing : await all.some([...ours, ...without, '--remotes'], servers.length === 0 ? MOST.sent : MOST.unsent);
  // Somebody may send or fetch something between two questions.
  return { unsent, elsewhere: Math.max(0, edge.inAll - unsent.inAll), coming, sent: await all.from(edge.inAll === 0 ? [head] : edge.known, MOST.sent) };
}

async function count(git: Git, root: string, { here, before, about = new AboutServers() }: { readonly here: Here; readonly before: KnownHistory | null; readonly about?: AboutServers }): Promise<KnownHistory> {
  const all = new Count(git, root);
  const { branch } = here;
  const [refs, printed] = await Promise.all([all.ask([...ASKS_FOR_BRANCHES, ON_SERVERS]), all.askIfAny(['config', '--null', '--get-regexp', ABOUT_SERVERS])]);
  const from = [branch, here.head, refs, printed, about.asWords].join('\n');
  if (before?.from === from) return before;
  const settings = settingsIn(printed);
  const { all: servers, ...two } = serversFor(branch ?? '', settings, about.chosenFor(branch ?? ''));
  const known = branchesIn(refs);
  const sideOf = async (server: string | null): Promise<Side | null> => {
    if (server === null || branch === null) return null;
    const name = `${ON_SERVERS}${server}/${branch}`;
    const seen = known.get(name);
    const isMissing = about.isMissing(name, seen ?? '');
    if (seen !== undefined && !isMissing) return await all.side(server, { name, head: seen }, settings);
    return { server, name, isThere: isMissing || follows(server, branch, settings) ? false : null, head: null, address: '', movedAt: null };
  };
  const goes = await sideOf(two.push);
  const pull = two.pull === two.push ? goes : await sideOf(two.pull);
  const push = goes === null || isOnePlace(goes.server, settings) ? goes : { ...goes, head: null };
  return { from, branch, head: here.head, servers, push, pull, fetched: await fetchedIn(root), ...await groupsOf(all, here, { push, pull, servers, without: withoutGone(known, about) }) };
}

/** Which commits there are, and which of them the servers have, as far as this computer knows: nobody is asked for it. */
export async function historyOf(git: Git, root: string, what: Parameters<typeof count>[2]): Promise<KnownHistory | NotNow> {
  try {
    return await count(git, root, what);
  } catch (error) {
    if (error instanceof Refused) return { refused: error.message };
    throw error;
  }
}

/** When git has heard of this branch the last time. After a fetch it writes down every branch it was told of, also when nothing was new. */
async function writtenAt({ isThere, address, movedAt }: Side, branch: string | null, fetched: string): Promise<number | null> {
  if (isThere !== true) return null;
  const [text, at] = await Promise.all([readFile(fetched, 'utf8').catch(() => ''), stat(fetched).then(({ mtimeMs }) => mtimeMs, () => 0)]);
  const isNamed = linesIn(text).some((line) => {
    const [, name, from = ''] = NAMED_AFTER_A_FETCH.exec(line) ?? [];
    return name === branch && plainAddress(from) === address;
  });
  return isNamed ? Math.max(at, movedAt ?? 0) : movedAt;
}

/** The same for a page. */
export async function tellHistory({ branch, servers, push, pull, unsent, elsewhere, coming, sent, fetched }: KnownHistory, now: number, about = new AboutServers()): Promise<History> {
  const ago = (at: number): number => Math.max(0, Math.round(now - at));
  const commits = (all: readonly KnownCommit[]): Commits['commits'] => all.map(({ at, ...commit }) => ({ ...commit, agoMs: ago(at) }));
  const some = (all: Some): Commits => ({ inAll: all.inAll, commits: commits(all.commits) });
  const sideFor = async (side: Side | null): Promise<ServerBranch | null> => {
    if (side === null) return null;
    // A server may have answered this window, and changed nothing by that.
    const times = [await writtenAt(side, branch, fetched), about.saidAt(side.name)].filter((at) => at !== null);
    return { server: side.server, isThere: side.isThere, ...side.head === null ? {} : { head: side.head }, saidAgoMs: times.length === 0 ? null : ago(Math.max(...times)) };
  };
  return { branch, servers, push: await sideFor(push), pull: await sideFor(pull), unsent: some(unsent), elsewhere, coming: some(coming), sent: commits(sent) };
}
