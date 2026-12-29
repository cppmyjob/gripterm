import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { NotNow } from '@gripterm/core';
import type { Mark } from '@gripterm/protocol';
import { AboutServers } from './about-servers';
import type { Git, Setting } from './git';
import { type KnownHistory, historyOf } from './history';
import { LOG_FORMAT, type Lines, filesBy, readLines } from './read-log';
import { readStatus } from './read-status';

/** So many commits of a person are looked back through for the files they work on. */
const MOST_COMMITS = 30;
/** Nothing a repository names is started to look at it. */
const PLAIN = ['--no-ext-diff', '--no-textconv', '--ignore-submodules=dirty'];
const A_FILTER = /^filter\..*\.(?:clean|process|required|smudge)$/su;
const IDENTITY = /^(.*) <[^<>]*> \d+ [+-]\d+\s*$/u;

/** A file that is not as the last commit has it. Paths are whole. */
interface ChangedNow {
  readonly path: string;
  readonly mark: Mark;
  /** Its path in the last commit, when it was another one. */
  readonly was: string | null;
}

/** Lines, and which text it was in which they were counted. */
interface Counted extends Lines {
  readonly writtenAt: number;
}

/** What git knows about a repository without asking anybody else. */
export interface Seen {
  readonly head: string | null;
  readonly changed: readonly ChangedNow[];
  /** Repositories in it that it does not know. */
  readonly nested: readonly string[];
  /** Files of the last commits of the person, with the time of the commit. */
  readonly mine: ReadonlyMap<string, number>;
  readonly counted: ReadonlyMap<string, Counted>;
  /** Which commits there are, or why nobody can tell. Null as long as nobody wanted to know, and it is an old answer when nobody wants to know now. */
  readonly history: KnownHistory | NotNow | null;
}

/** What somebody wants to know this time, and what was seen the last time. */
export interface Look {
  readonly before: Seen | null;
  /** The lines that have come and gone. */
  readonly count: boolean;
  readonly commits?: boolean;
  /** What is known of the servers besides. */
  readonly about?: AboutServers;
}

const orNothing = (text: NotNow | string): string => (typeof text === 'string' ? text : '');
const writtenAt = async (file: string): Promise<number | null> => await stat(file).then(({ mtimeMs }) => mtimeMs, () => null);

const CANNOT_BE_KEPT: NotNow = { refused: 'This repository names a program that git would start, and the name cannot be switched off. So git is not asked about it.' };

/**
 * A repository may have filters of its own: programs a file goes through before git compares
 * it. They stay where they are, and the ones of the person run as always. When nobody can say
 * which there are, or one of them cannot be named again, nobody looks.
 */
async function withoutItsFilters(git: Git, root: string): Promise<NotNow | readonly Setting[]> {
  const printed = await git.bytes(root, ['config', '--show-scope', '--null', '--name-only', '--list']);
  if ('refused' in printed) return printed;
  // Byte by byte: a name may be written in other letters than ours.
  const fields = printed.toString('latin1').split('\0');
  const own = fields.filter((name, at) => at % 2 === 1 && ['local', 'worktree'].includes(fields[at - 1] ?? '') && A_FILTER.test(name)).map((name) => Buffer.from(name, 'latin1'));
  if (own.some((name) => !Buffer.from(name.toString()).equals(name))) return CANNOT_BE_KEPT;
  const settings = [...new Set(own.map(String))].map((name) => [name, name.endsWith('.required') ? 'false' : ''] as const);
  // An old git does not know the only way to name one of these, so it is asked whether it has listened.
  const odd = settings.filter(([name]) => name.includes('='));
  const heard = await Promise.all(odd.map(async ([name, value]) => await git.text(root, ['config', '--get', name], { settings }) === `${value}\n`));
  return heard.includes(false) ? CANNOT_BE_KEPT : settings;
}

/** By the name git would write into a commit now. */
async function filesOfThePerson(git: Git, root: string): Promise<ReadonlyMap<string, number>> {
  const [, name] = IDENTITY.exec(orNothing(await git.text(root, ['var', 'GIT_AUTHOR_IDENT']))) ?? [];
  if (name === undefined) return new Map();
  // Another name may end like this one, so the names are compared again.
  const printed = await git.text(root, ['log', '-z', '--no-merges', `--max-count=${MOST_COMMITS}`, '--fixed-strings', `--author=${name} <`, '--name-only', '--no-renames', '--diff-filter=d', LOG_FORMAT]);
  return new Map([...filesBy(name, orNothing(printed))].map(([way, at]) => [path.join(root, way), at]));
}

/** What was counted stays true as long as nobody has written into the file. */
async function countLines(git: Git, root: string, { settings, changed }: { readonly settings: readonly Setting[]; readonly changed: readonly ChangedNow[] }): Promise<Seen['counted']> {
  // The times first: a file that is written meanwhile must not get the lines of the text before it.
  const times = new Map(await Promise.all(changed.map(async ({ path: file }) => [file, await writtenAt(file)] as const)));
  const lines = readLines(orNothing(await git.text(root, ['diff', '--numstat', '-z', '-M', ...PLAIN, 'HEAD'], { settings })));
  return new Map([...lines].flatMap(([way, count]) => {
    const file = path.join(root, way);
    const at = times.get(file) ?? null;
    return at === null ? [] : [[file, { ...count, writtenAt: at }]];
  }));
}

/** What was found holds until there is another commit. */
async function workOfThePerson(git: Git, root: string, head: string | null, before: Seen | null): Promise<Seen['mine']> {
  if (head === null) return new Map();
  return before?.head === head ? before.mine : await filesOfThePerson(git, root);
}

/** Of the commits the old answer stays when nobody wants to see them now. */
async function commitsOf(git: Git, root: string, { here, before, commits = false, about = new AboutServers() }: Omit<Look, 'count'> & { readonly here: Pick<ReturnType<typeof readStatus>, 'branch' | 'head'> }): Promise<Seen['history']> {
  const known = before?.history ?? null;
  return commits ? await historyOf(git, root, { here, about, before: known === null || 'refused' in known ? null : known }) : known;
}

/** Looks at a repository, or says in the words of git why not. Lines are only counted when nobody works there: that can disturb whoever writes a large file. */
export async function lookAt(git: Git, root: string, { count, ...how }: Look): Promise<NotNow | Seen> {
  const { before } = how;
  const settings = await withoutItsFilters(git, root);
  if ('refused' in settings) return settings;
  const printed = await git.text(root, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all', '--ignore-submodules=dirty'], { settings });
  if (typeof printed !== 'string') return printed;
  const { branch, head, changed: ways, nested } = readStatus(printed);
  const changed = ways.map(({ way, mark, was }) => ({ path: path.join(root, way), mark, was: was === null ? null : path.join(root, was) }));
  const [mine, counted, history] = await Promise.all([
    workOfThePerson(git, root, head, before),
    head === null || !count ? before?.counted ?? new Map<string, Counted>() : countLines(git, root, { settings, changed }),
    commitsOf(git, root, { ...how, here: { branch, head } }),
  ]);
  return { head, changed, nested: nested.map((way) => path.join(root, way)), mine, counted, history };
}
