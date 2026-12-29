import path from 'node:path';
import { type NotNow, wayTo } from '@gripterm/core';
import type { CommittedFile } from '@gripterm/protocol';
import type { Git } from './git';
import { readNameStatus } from './read-status';

const NUMBER = /^[\da-f]{40,64}$/u;
const PARENT = /^parent ([\da-f]+)$/mu;
/** Nobody reads a longer list. What is cut is counted. */
const MOST_FILES = 2000;
/** Nothing a repository names is started to look at it. */
const PLAIN = ['--no-ext-diff', '--no-textconv'];

/** A commit, and the one before it that it is compared with: of a merge that is the branch it was made in. Null when it is the first one of all. */
interface Pair {
  readonly id: string;
  readonly parent: string | null;
}

async function pairOf(git: Git, root: string, id: string): Promise<NotNow | Pair> {
  if (!NUMBER.test(id)) return { refused: 'This is no number of a commit.' };
  // Git hides where a copy begins that has not all commits. The commit itself says it.
  const printed = await git.text(root, ['cat-file', 'commit', id]);
  if (typeof printed !== 'string') return printed;
  const [header = ''] = printed.split('\n\n', 1);
  return { id, parent: PARENT.exec(header)?.[1] ?? null };
}

/** Which files a commit has changed. Of a merge these are all it has brought. */
export async function filesOf(git: Git, root: string, id: string): Promise<NotNow | { readonly files: readonly CommittedFile[]; readonly inAll: number }> {
  const pair = await pairOf(git, root, id);
  if ('refused' in pair) return pair;
  const trees = pair.parent === null ? ['--root', id] : [pair.parent, id];
  const read = async (moved: string): Promise<NotNow | string> => await git.text(root, ['diff-tree', '-r', '-z', '--name-status', '--no-commit-id', moved, ...PLAIN, ...trees]);
  // Git finds a file that was moved by its text, and a copy may not have all of them.
  const found = await read('-M');
  const printed = typeof found === 'string' ? found : await read('--no-renames');
  if (typeof printed !== 'string') return { refused: `This copy of the repository does not have what was before this commit. ${printed.refused}` };
  const files = readNameStatus(printed).map(({ way, mark, was }) => ({ path: path.join(root, way), mark, was: was === null ? null : path.join(root, was) }));
  return { files: files.slice(0, MOST_FILES), inAll: files.length };
}

/** The bytes of a file in one commit; null when it is not there. */
async function bytesIn(git: Git, root: string, commit: string | null, file: string): Promise<Buffer | NotNow | null> {
  const name = commit === null ? { refused: '' } : await git.text(root, ['rev-parse', '--verify', '--quiet', `${commit}:${wayTo(root, file) ?? ''}`]);
  return typeof name === 'string' ? await git.bytes(root, ['cat-file', 'blob', name.trim()]) : null;
}

/** A file as a commit has left it, and as it was before that. */
export async function change(git: Git, { folder, id, path: file, was }: { readonly folder: string; readonly id: string; readonly path: string; readonly was: string | null }): Promise<NotNow | { readonly now: Buffer | null; readonly before: Buffer | null }> {
  const pair = await pairOf(git, folder, id);
  if ('refused' in pair) return pair;
  const [now, before] = await Promise.all([bytesIn(git, folder, id, file), bytesIn(git, folder, pair.parent, was ?? file)]);
  if (now !== null && 'refused' in now) return now;
  return before !== null && 'refused' in before ? before : { now, before };
}
