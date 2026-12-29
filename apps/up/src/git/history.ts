import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { NotNow } from '@gripterm/core';
import type { Commits, History, ServerBranch } from '@gripterm/protocol';
import type { Git } from './git';
import { COMMIT_FORMAT, type KnownCommit, commitsIn } from './read-log';
import { follows, serversFor, settingsIn } from './servers';

/** Whoever sends something wants to see all of it, so of that the list is long. Of the rest nobody reads that far. */
const MOST = { unsent: 500, coming: 100, sent: 30 };
const SECOND = 1000;
/** The settings that say where a branch belongs, and those that turn an address into another one. */
const ABOUT_SERVERS = String.raw`^(branch|remote)\.|\.insteadof$`;
const REWRITES = '.insteadof';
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
  /** Of the server, without what git leaves out when it writes it down. */
  readonly address: string;
  /** When that branch has moved here the last time. */
  readonly movedAt: number | null;
}

/** The commits of a repository, as they were found the last time. */
export interface KnownHistory extends Omit<History, 'coming' | 'pull' | 'push' | 'sent' | 'unsent'> {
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
  public async side(server: string, name: string, settings: ReadonlyMap<string, readonly string[]>): Promise<Side> {
    const written = [...settings.keys()].some((key) => key.endsWith(REWRITES)) ? undefined : settings.get(`remote.${server}.url`)?.[0];
    const [address, moved] = await Promise.all([written ?? this.ask(['remote', 'get-url', server]), this.ask(['log', '-g', '-1', '--format=%gd', '--date=unix', name, '--'])]);
    const [, time] = /@\{(\d+)\}/u.exec(moved) ?? [];
    return { server, name, isThere: true, address: plainAddress(address), movedAt: time === undefined ? null : Number(time) * SECOND };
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

/** What a branch is compared with to see what is not sent. One that is not known to its server is compared with everything this one has, and one that goes to an address with every server. */
function sentTo(push: Side | null, servers: readonly string[]): string {
  if (push === null || !servers.includes(push.server)) return '--remotes';
  return push.isThere === true ? push.name : `--remotes=${push.server}`;
}

/** The commits that are not sent, those that come, and the rest. */
async function groupsOf(all: Count, { head }: Here, { push, pull, servers }: Pick<KnownHistory, 'pull' | 'push' | 'servers'>): Promise<Pick<KnownHistory, 'coming' | 'elsewhere' | 'sent' | 'unsent'>> {
  const nothing: Some = { commits: [], inAll: 0 };
  const comes = pull?.isThere === true ? all.some([pull.name, ...head === null ? [] : ['--not', head]], MOST.coming) : nothing;
  if (head === null) return { unsent: nothing, elsewhere: 0, coming: await comes, sent: [] };
  const ours = [head, '--not', sentTo(push, servers)];
  const [coming, edge] = await Promise.all([comes, all.edge(ours)]);
  const unsent = edge.inAll === 0 ? nothing : await all.some([...ours, '--remotes'], servers.length === 0 ? MOST.sent : MOST.unsent);
  // Somebody may send or fetch something between two questions.
  return { unsent, elsewhere: Math.max(0, edge.inAll - unsent.inAll), coming, sent: await all.from(edge.inAll === 0 ? [head] : edge.known, MOST.sent) };
}

async function count(git: Git, root: string, { here, before }: { readonly here: Here; readonly before: KnownHistory | null }): Promise<KnownHistory> {
  const all = new Count(git, root);
  const { branch } = here;
  const [refs, printed] = await Promise.all([all.ask(['for-each-ref', '--format=%(objectname) %(refname)', 'refs/remotes']), all.askIfAny(['config', '--null', '--get-regexp', ABOUT_SERVERS])]);
  const from = [branch, here.head, refs, printed].join('\n');
  if (before?.from === from) return before;
  const settings = settingsIn(printed);
  const { all: servers, ...two } = serversFor(branch ?? '', settings);
  const known = new Set(linesIn(refs).map((line) => line.slice(line.indexOf(' ') + 1)));
  const sideOf = async (server: string | null): Promise<Side | null> => {
    if (server === null || branch === null) return null;
    const name = `refs/remotes/${server}/${branch}`;
    return known.has(name) ? await all.side(server, name, settings) : { server, name, isThere: follows(server, branch, settings) ? false : null, address: '', movedAt: null };
  };
  const push = await sideOf(two.push);
  const pull = two.pull === two.push ? push : await sideOf(two.pull);
  return { from, branch, servers, push, pull, fetched: await fetchedIn(root), ...await groupsOf(all, here, { push, pull, servers }) };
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

/** When the server has said the last time where this branch is. After a fetch git writes down every branch it was told of, also when nothing was new. */
async function saidAt({ isThere, address, movedAt }: Side, branch: string | null, fetched: string): Promise<number | null> {
  if (isThere !== true) return null;
  const [text, writtenAt] = await Promise.all([readFile(fetched, 'utf8').catch(() => ''), stat(fetched).then(({ mtimeMs }) => mtimeMs, () => 0)]);
  const isNamed = linesIn(text).some((line) => {
    const [, name, from = ''] = NAMED_AFTER_A_FETCH.exec(line) ?? [];
    return name === branch && plainAddress(from) === address;
  });
  return isNamed ? Math.max(writtenAt, movedAt ?? 0) : movedAt;
}

/** The same for a page. */
export async function tellHistory({ branch, servers, push, pull, unsent, elsewhere, coming, sent, fetched }: KnownHistory, now: number): Promise<History> {
  const ago = (at: number): number => Math.max(0, Math.round(now - at));
  const commits = (all: readonly KnownCommit[]): Commits['commits'] => all.map(({ at, ...commit }) => ({ ...commit, agoMs: ago(at) }));
  const some = (all: Some): Commits => ({ inAll: all.inAll, commits: commits(all.commits) });
  const sideFor = async (side: Side | null): Promise<ServerBranch | null> => {
    if (side === null) return null;
    const at = await saidAt(side, branch, fetched);
    return { server: side.server, isThere: side.isThere, saidAgoMs: at === null ? null : ago(at) };
  };
  return { branch, servers, push: await sideFor(push), pull: await sideFor(pull), unsent: some(unsent), elsewhere, coming: some(coming), sent: commits(sent) };
}
