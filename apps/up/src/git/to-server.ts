import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../programs/environment';
import type { Login } from '../system/windows/tortoise';
import type { AboutServers } from './about-servers';
import { type Git, NO_TIDYING, STOPPED, goingEnvironment } from './git';
import { ASKS_FOR_BRANCHES, branchesIn, withoutGone } from './history';
import { removeLeftLocks } from './left-lock';
import { type Ready, merge, prepare, standsOn } from './merge';
import { type Settings, follows, isYes, lastOf, serversFor, settingsOf } from './servers';
import { type Way, throughEach } from './ways';

/** What the person saw when they pressed the button. */
interface Shown {
  readonly branch: string;
  /** The newest commit of it. */
  readonly head: string | null;
  /** The commit the server had there, or nothing when it had no such branch; null when nobody knows. */
  readonly theirs?: string | null;
}

/** Somebody has gone to a server, and this is how to follow them. */
export interface Trip {
  readonly root: string;
  readonly shown: Shown;
  readonly about: AboutServers;
  /** The person does not want it any more. */
  readonly stop: AbortSignal;
  /** What git says at this moment. */
  readonly hears: (words: string) => void;
}
export interface End {
  readonly state: 'asks' | 'done' | 'failed';
  readonly words: string;
}
/** How something is brought here. */
export interface Bringing {
  /** The person knows that somebody works there. */
  readonly isSure: boolean;
  readonly works: () => boolean;
  readonly merges: Parameters<typeof merge>[2]['merges'];
}

/** The same with everything git is set to. */
interface Going extends Trip {
  readonly settings: Settings;
}

/** Everything is here, nothing stands in the way, and this is how many commits are new. */
interface Brought {
  readonly ready: Ready;
  readonly count: number;
  readonly way: Way;
}

interface World {
  readonly git: Git;
  readonly env: FullEnv;
  readonly login: () => Promise<Login | null>;
}

const NO_SUCH_BRANCH = /couldn't find remote ref/iu;
const NO_SUCH_COMMAND = /is not a git command/iu;
/** So a person tells Git LFS for good to leave large files where they are. */
const LEAVES_THEM = /\s--skip(?:\s|$)/u;
/** Git compares where the server is with where it was in the list, before it sends anything. */
const SOMEWHERE_ELSE = '(stale info)';
/** So much of the number of a commit is enough for a person. */
const SHORT = 7;
const IN_THE_WAY = 'Git cannot write that down here: the name of an old branch of the server is in its way. In a terminal this takes it away: git remote prune';
const CUT = 'It was stopped after that: a hook may have left something half done.';
const CHANGED = 'This branch is another one now than the list has shown, so nothing was done. Look at it again.';

const failed = (words: string): End => ({ state: 'failed', words });
const done = (words: string): End => ({ state: 'done', words });
const nameOn = (server: string, branch: string): string => `refs/remotes/${server}/${branch}`;
const commits = (count: number): string => (count === 1 ? '1 commit' : `${count} commits`);
/** What there is for the person. Null when the server does not have the branch. */
function newsOf({ shown: { branch } }: Trip, server: string, news: number | null): string {
  if (news === null) return `${server} has no branch ${branch} yet.`;
  return news === 0 ? `Nothing new on ${server}/${branch}.` : `${commits(news)} on ${server}/${branch} ${news === 1 ? 'is' : 'are'} not here yet.`;
}

/** Whether a merge would go for large files at all: when git gives them to Git LFS, and the person has not told that one to leave them where they are, for good or for this moment. */
export function takesLarge(settings: Settings, env: FullEnv): boolean {
  const filters = ['smudge', 'process'].map((what) => lastOf(settings, `filter.lfs.${what}`)).filter((filter) => filter !== '');
  return filters.length > 0 && !filters.some((filter) => LEAVES_THEM.test(filter)) && !isYes(env.GIT_LFS_SKIP_SMUDGE ?? '');
}

/** Does what a person wants of a server. It never forces anything, and it changes files only by going on from where the branch is. */
export class ToServer {
  private readonly _world: World;

  constructor(world: World) {
    this._world = world;
  }

  /** Asks each of these servers where it has this branch. */
  public async check(trip: Trip, servers: readonly string[]): Promise<End> {
    return await this._with(trip, async (going) => await this._check(going, servers));
  }

  /** Brings what the server has. Nothing is merged when somebody works there, unless the person is sure. */
  public async pull(trip: Trip, server: string, how: Bringing): Promise<End> {
    return await this._with(trip, async (going) => await this._pull(going, server, how));
  }

  /** Sends the commits the person has seen, and no other ones: when the server is not where the list has shown it, nothing goes there. */
  public async push(trip: Trip, server: string): Promise<End> {
    return await this._with(trip, async (going) => await this._push(going, server));
  }

  /** The settings are read once for all of it. Without them nobody knows what a merge would do, so nothing is done. */
  private async _with(trip: Trip, does: (going: Going) => Promise<End>): Promise<End> {
    const settings = await settingsOf(this._world.git, trip.root);
    return 'refused' in settings ? failed(settings.refused) : await does({ ...trip, settings });
  }

  private async _check(trip: Going, servers: readonly string[]): Promise<End> {
    const said: string[] = [];
    let isRefused = false;
    for (const server of servers) {
      const found = await this._fetch(trip, server);
      isRefused ||= 'refused' in found;
      if (!('refused' in found) && found.theirs === null) await this._askForAll(trip, server, found.way);
      said.push('refused' in found ? `${server}: ${found.refused}` : newsOf(trip, server, found.theirs === null ? null : (await this._between(trip, found.theirs)).news));
    }
    return { state: isRefused ? 'failed' : 'done', words: said.join('\n') };
  }

  private async _pull(trip: Going, server: string, { isSure, works, merges }: Bringing): Promise<End> {
    const { shown, stop } = trip;
    const brought = await this._bring(trip, server);
    if ('state' in brought) return brought;
    const { ready, count, way } = brought;
    if (!await this._isAsShown(trip)) return failed(CHANGED);
    // Nobody can come between this look and the merge.
    if (stop.aborted) return failed(STOPPED.refused);
    if (works() && !isSure) return { state: 'asks', words: `${commits(count)} can come from ${server}/${shown.branch}, but an agent works in this folder now, and its files would change under it.` };
    const end = await merge(this._world.git, ready, { env: way.env, hears: trip.hears, stop, merges });
    if ('refused' in end) return failed(end.refused);
    return done(`${commits(count)} ${count === 1 ? 'has' : 'have'} come from ${server}/${shown.branch}.${end.isCut ? ` ${CUT}` : ''}`);
  }

  private async _push(trip: Going, server: string): Promise<End> {
    const { root, shown: { branch, head } } = trip;
    if (head === null || !await this._isAsShown(trip)) return failed(CHANGED);
    const lease = await this._leaseOf(trip, server, head);
    if ('state' in lease) return lease;
    const [name, since] = [nameOn(server, branch), Date.now()];
    const { answer } = await this._go(trip, server, 'push', ['--no-follow-tags', '--recurse-submodules=check', ...lease, '--', server, `${head}:refs/heads/${branch}`]);
    if (typeof answer !== 'string' && trip.stop.aborted) {
      await removeLeftLocks(this._world.git, root, { names: [name], since });
      return failed('It was stopped. The commits may have arrived all the same: Check now tells.');
    }
    if (typeof answer !== 'string') return failed(answer.refused.includes(SOMEWHERE_ELSE) ? `${server}/${branch} is not where the list has shown it any more, so nothing was sent. Check now tells where it is.` : answer.refused);
    await this._remember(trip, server, name, head);
    const isSeen = await this._read(root, ['rev-parse', '--verify', '--quiet', name]) !== '';
    return done(`Everything up to ${head.slice(0, SHORT)} is on ${server}/${branch} now.${isSeen ? '' : ` ${IN_THE_WAY} ${server}`}`);
  }

  /**
   * Git sends what the server does not have, and that is more than the list has shown when somebody
   * has taken commits back there. So the server has to be where it was in the list. Git calls that a
   * force, but where it was is a commit under ours, so nothing is ever thrown away there. Or this
   * says why nothing shall go.
   */
  private async _leaseOf(trip: Going, server: string, head: string): Promise<End | readonly string[]> {
    const { root, shown: { branch, theirs = null } } = trip;
    if (theirs === null) return [];
    const isLess = theirs === '' && await this._hasShownLess(trip, server, head);
    if (typeof isLess !== 'boolean') return failed(`Nothing was sent: nobody could tell whether other branches are gone from ${server}, and then more would go than the list has shown.\n${isLess.refused}`);
    if (isLess) return failed(`Other branches are gone from ${server}, and the list did not know that. It shows now all that would be sent: look at it again.`);
    if (theirs !== '' && typeof await this._world.git.text(root, ['merge-base', '--is-ancestor', theirs, head]) !== 'string') return failed(`${server}/${branch} and this branch have gone apart, so it would refuse these commits. Bring them together first, in a terminal, or ask the agent to.`);
    return [`--force-with-lease=refs/heads/${branch}:${theirs}`];
  }

  /** Everything that is needed to go on to where the server is; or why there is nothing to go on to, or no way. */
  private async _bring(trip: Going, server: string): Promise<Brought | End> {
    const found = await this._fetch(trip, server);
    if ('refused' in found) return failed(found.refused);
    const { theirs, way } = found;
    const { root, settings, shown: { branch, head } } = trip;
    const { ours, news } = theirs === null ? { ours: 0, news: 0 } : await this._between(trip, theirs);
    if (theirs === null || news === 0) return done(newsOf(trip, server, theirs === null ? null : 0));
    if (ours > 0) return failed(`${server}/${branch} and this branch have gone apart: ${commits(news)} there and ${ours} here. Nothing was changed. Bring them together in a terminal, or ask the agent to.`);
    const ready = await this._bringTexts(trip, server, theirs, way) ?? await prepare(this._world.git, { root, branch, isFirst: head === null, isPart: isYes(lastOf(settings, 'core.sparsecheckout')), theirs });
    return 'refused' in ready ? failed(ready.refused) : { ready, count: news, way };
  }

  /** A branch that is new there is compared with every other one of that server, and git goes on to show those that are gone. When it does not answer the list goes by what git has. */
  private async _askForAll({ root, about, stop }: Trip, server: string, { env }: Way): Promise<NotNow | string> {
    const { git } = this._world;
    const answer = await git.go(root, ['ls-remote', '--heads', '--', server], { env, stop });
    if (typeof answer !== 'string') return answer;
    const there = new Set(answer.split('\n').map((line) => line.split('\t')[1]?.replace('refs/heads/', nameOn(server, ''))));
    const known = await git.text(root, [...ASKS_FOR_BRANCHES, nameOn(server, '')]);
    if (typeof known !== 'string') return known;
    for (const [name, id] of branchesIn(known.trim())) {
      if (!there.has(name) && name !== nameOn(server, 'HEAD')) about.hear(name, false, id);
      else if (about.isMissing(name, id)) about.forget(name);
    }
    return answer;
  }

  /** Whether more of it is new to the server than the list has shown, or why nobody can tell. It is asked again, because nobody has told git which branches are gone there. */
  private async _hasShownLess(trip: Going, server: string, head: string): Promise<NotNow | boolean> {
    const { root, about, settings, shown: { branch } } = trip;
    const { git } = this._world;
    const known = await git.text(root, [...ASKS_FOR_BRANCHES, 'refs/remotes/']);
    if (typeof known !== 'string') return known;
    const count = async (): Promise<NotNow | string> => await git.text(root, ['rev-list', '--count', head, '--not', ...withoutGone(branchesIn(known.trim()), about), `--remotes=${server}`, '--']);
    const before = await count();
    if (typeof before !== 'string') return before;
    const { answer } = await throughEach(this._world, { root, server, branch, what: 'fetch', settings }, async (way) => await this._askForAll(trip, server, way));
    if (typeof answer !== 'string') return answer;
    const after = await count();
    return typeof after === 'string' ? Number(after) > Number(before) : after;
  }

  /** The server has it now. Git does not write that down in a copy that follows other branches only. A branch that is linked with none is linked with this one when it would come from there too; what a person has linked stays. */
  private async _remember({ root, about, settings, shown: { branch } }: Going, server: string, name: string, head: string): Promise<void> {
    const { git } = this._world;
    about.hear(name, true);
    const how = { env: goingEnvironment(this._world.env) };
    if (!follows(server, branch, settings)) await git.go(root, ['update-ref', name, head], how);
    const isLinked = ['remote', 'merge'].some((what) => settings.has(`branch.${branch}.${what}`));
    if (isLinked || serversFor(branch, settings, about.chosenFor(branch)).pull !== server) return;
    // The way there may have taken long, and somebody may have linked it since.
    if (await this._read(root, ['config', '--get', `branch.${branch}.remote`]) !== '') return;
    await git.go(root, ['config', `branch.${branch}.remote`, server], how);
    await git.go(root, ['config', `branch.${branch}.merge`, `refs/heads/${branch}`], how);
  }

  /** Asks for this one branch by its name: a copy may know only one, and the others are of nobody's interest now. Neither are the tags: there may be thousands, and one that was moved would refuse all of it. The next fetch in a terminal brings them. */
  private async _fetch(trip: Going, server: string): Promise<NotNow | { readonly theirs: string | null; readonly way: Way }> {
    const name = nameOn(server, trip.shown.branch);
    const since = Date.now();
    const { answer, way } = await this._go(trip, server, 'fetch', ['--no-prune', '--no-tags', '--no-recurse-submodules', '--', server, `+refs/heads/${trip.shown.branch}:${name}`]);
    const isThere = typeof answer === 'string';
    if (!isThere && trip.stop.aborted) {
      await removeLeftLocks(this._world.git, trip.root, { names: [name], since });
      return STOPPED;
    }
    if (!isThere && !NO_SUCH_BRANCH.test(answer.refused)) return answer;
    const seen = await this._world.git.text(trip.root, ['rev-parse', '--verify', name]);
    if (isThere && typeof seen !== 'string') return seen;
    const now = typeof seen === 'string' ? seen.trim() : '';
    trip.about.hear(name, isThere, isThere ? '' : now);
    return { theirs: isThere ? now : null, way };
  }

  /** The large files of Git LFS, and in a copy that is not whole the texts. The merge would go for them itself, in the middle, and could be refused there. */
  private async _bringTexts(trip: Going, server: string, theirs: string, way: Way): Promise<NotNow | null> {
    const { git } = this._world;
    const go = async (args: readonly string[]): Promise<NotNow | string> => await git.go(trip.root, args, { env: way.env, hears: trip.hears, stop: trip.stop });
    const isPartial = isYes(lastOf(trip.settings, `remote.${server}.promisor`));
    const texts = isPartial ? await go(['diff', '--numstat', '--no-ext-diff', '--no-textconv', '--no-renames', await standsOn(git, { root: trip.root, isFirst: trip.shown.head === null }), theirs]) : '';
    if (typeof texts !== 'string') return texts;
    const hasLarge = takesLarge(trip.settings, this._world.env) && typeof await go(['grep', '-l', '-F', 'filter=lfs', theirs, '--', '.gitattributes', '*/.gitattributes']) === 'string';
    const files = hasLarge ? await go(['lfs', 'fetch', server, theirs]) : '';
    // Without Git LFS on this computer its files are only named, here as in a console.
    return typeof files === 'string' || NO_SUCH_COMMAND.test(files.refused) ? null : files;
  }

  private async _go({ root, stop, hears, settings, shown: { branch } }: Going, server: string, what: 'fetch' | 'push', args: readonly string[]): Promise<{ readonly answer: NotNow | string; readonly way: Way }> {
    return await throughEach(this._world, { root, server, branch, what, settings }, async ({ env }) => (stop.aborted ? STOPPED : await this._world.git.go(root, [what, '--progress', ...args], { env, hears, stop, settings: NO_TIDYING })));
  }

  /** What a look prints, without its end; nothing when git refuses. */
  private async _read(root: string, args: readonly string[]): Promise<string> {
    const printed = await this._world.git.text(root, args);
    return typeof printed === 'string' ? printed.trim() : '';
  }

  /** So many commits each side has that the other one does not. It is the branch that was shown: somebody may have gone to another one by now. When git cannot count them nobody says that there are none. */
  private async _between({ root, shown: { branch, head } }: Trip, theirs: string): Promise<{ readonly ours: number; readonly news: number }> {
    const what = head === null ? [theirs] : ['--left-right', `refs/heads/${branch}...${theirs}`];
    const printed = await this._world.git.text(root, ['rev-list', '--count', ...what, '--']);
    if (typeof printed !== 'string') throw new Error(printed.refused);
    const counts = printed.split('\t').map(Number);
    return { ours: head === null ? 0 : counts[0] ?? 0, news: counts.at(-1) ?? 0 };
  }

  /** The same branch is in the folder, and the commit that was shown is still in it. */
  private async _isAsShown({ root, shown: { branch, head } }: Trip): Promise<boolean> {
    const ours = `refs/heads/${branch}`;
    if (head !== null) return await this._read(root, ['for-each-ref', '--format=%(HEAD)', `--contains=${head}`, ours]) === '*';
    // There was no commit yet, and there may be one by now.
    return await this._read(root, ['symbolic-ref', '--quiet', 'HEAD']) === ours && await this._read(root, ['rev-parse', '--verify', '--quiet', 'HEAD']) === '';
  }
}
