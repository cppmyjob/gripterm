import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../programs/environment';
import { type Changes, NO_FILE, changesIn, heldOpen, inTheWay, standsOf } from './files-of-a-merge';
import { type Git, NO_TIDYING, STOPPED, type Setting } from './git';
import { removeLeftLocks } from './left-lock';

/** From where a folder is to where a server is. */
export interface Step {
  readonly root: string;
  readonly branch: string;
  /** Nothing is committed here yet. */
  readonly isFirst: boolean;
  /** The commit the server was at. Somebody else may fetch meanwhile, and nobody has looked at what comes then. */
  readonly theirs: string;
}
/** Nothing stands in the way of it. */
export interface Ready extends Step {
  readonly changes: Changes;
  /** How the files stood that it changes. */
  readonly before: ReadonlyMap<string, string>;
}
interface How {
  readonly env: FullEnv;
  readonly hears: (words: string) => void;
  readonly stop: AbortSignal;
  /** From now on files are being changed, and half of that would be worse than all of it. It tells whether that is over: then a hook may still run. */
  readonly merges: (isMerged: () => Promise<boolean>) => void;
}

/** Git would stop in the middle of the files at a path that is too long for old programs. */
const FOR_FILES: readonly Setting[] = [...NO_TIDYING, ['core.longpaths', 'true']];
/** Every way to say no to what git may be set to do with a merge: only on, with all of it, and nothing hidden or written over. A way to join two sides has to be named, or one that throws theirs away may count. Nobody reads the table of changes, and it takes git longer than the merge. */
const ONLY_ON = ['merge', '--ff-only', '--no-stat', '--no-squash', '--no-autostash', '--no-overwrite-ignore', '--strategy=recursive'];
/** Of a long list of files the first ones are enough. */
const MOST_NAMES = 10;

const named = (words: string, files: readonly string[]): string => [words, ...files.slice(0, MOST_NAMES), ...files.length > MOST_NAMES ? [`and ${files.length - MOST_NAMES} more`] : []].join('\n');

/** What the folder stands on, for git. Before the first commit that is nothing, and nothing has a number too. */
export async function standsOn(git: Git, { root, isFirst }: Pick<Step, 'isFirst' | 'root'>): Promise<string> {
  const nothing = isFirst ? await git.text(root, ['hash-object', '-t', 'tree', '--stdin']) : 'HEAD';
  return typeof nothing === 'string' ? nothing.trim() : 'HEAD';
}

/** Looks whether it can be done as a whole, or says what stands in the way. */
export async function prepare(git: Git, step: Step): Promise<NotNow | Ready> {
  const { root, isFirst, theirs } = step;
  const printed = await git.text(root, ['diff-tree', '-r', '-z', '--no-renames', await standsOn(git, step), theirs]);
  if (typeof printed !== 'string') return printed;
  const changes = changesIn(printed);
  // Git itself looks after what it does not know, but not before the first commit, and not where only a part of the files is here.
  const isPart = await git.text(root, ['config', '--type=bool', '--get', 'core.sparseCheckout']) === 'true\n';
  const lost = await inTheWay(root, { ...changes, come: [...changes.instead.map((way) => ({ way, isFolder: false })), ...isFirst || isPart ? changes.come : []] });
  if (lost.length > 0) return { refused: named('This is here already, and Pull would write over it. Move it away first:', lost) };
  // One that goes may stay when somebody holds it, and git finishes all the same.
  const held = await heldOpen(root, changes.changed);
  if (held.length > 0) return { refused: named('Another program has these files open, and Pull would stop in the middle of it. Close them first:', held) };
  return { ...step, changes, before: await standsOf(root, [...changes.changed, ...changes.gone, ...changes.come.map(({ way }) => way)]) };
}

/** What a merge that has not come to its end has left; nothing when it has not begun. Somebody else may be writing into the same files, and theirs are not the ones of the server. */
async function leftBy(git: Git, { root, before, changes }: Ready): Promise<readonly string[]> {
  const after = await standsOf(root, [...before.keys()]);
  const moved = [...before].filter(([way, stood]) => after.get(way) !== stood).map(([way]) => way);
  // Git reads one name in each line.
  const here = moved.filter((way) => after.get(way) !== NO_FILE && !way.includes('\n'));
  const printed = here.length === 0 ? '' : await git.text(root, ['hash-object', '--stdin-paths'], { text: `${here.join('\n')}\n` });
  const isKnown = typeof printed === 'string';
  const ids = new Map(isKnown ? printed.split('\n').map((id, at) => [here[at], id]) : []);
  const gone = new Set(changes.gone);
  const isMissing = (way: string): boolean => after.get(way) === NO_FILE;
  const there = moved.filter((way) => (isMissing(way) ? gone.has(way) : !isKnown || ids.get(way) === changes.ids.get(way)));
  const lost = moved.filter((way) => isMissing(way) && !gone.has(way));
  return [
    ...there.length === 0 ? [] : [named(`It has stopped in the middle. The branch is where it was, and these ${isKnown ? 'are' : 'may be'} as on the server already, so git shows them as changed:`, there)],
    ...lost.length === 0 ? [] : [named('These were taken away, and the new ones have not come:', lost)],
  ];
}

/** Goes on to where the server is, or says why not. Cut means that somebody has stopped it when the files were done already. */
export async function merge(git: Git, ready: Ready, { env, hears, stop, merges }: How): Promise<NotNow | { readonly isCut: boolean }> {
  const { root, branch, theirs } = ready;
  const since = Date.now();
  const isMerged = async (): Promise<boolean> => typeof await git.text(root, ['merge-base', '--is-ancestor', theirs, 'HEAD']) === 'string';
  merges(isMerged);
  const answer = await git.go(root, [...ONLY_ON, theirs], { env, hears, stop, settings: FOR_FILES });
  if (typeof answer === 'string') return { isCut: false };
  const isCut = answer === STOPPED && await isMerged();
  // A lock of the files that is there when they are done is of somebody else: of a hook, or of an agent that commits.
  if (answer === STOPPED) await removeLeftLocks(git, root, { names: ['HEAD', `refs/heads/${branch}`, ...isCut ? [] : ['index']], since });
  return isCut ? { isCut } : { refused: [answer.refused, ...await leftBy(git, ready)].join('\n') };
}
