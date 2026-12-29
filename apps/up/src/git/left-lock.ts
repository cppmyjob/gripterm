import { rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Git } from './git';

/** Whoever else writes there is done with it long before that. */
const A_MOMENT_MS = 1000;

/** The number of the file tells it from another one of that name. When it was made does not: Windows gives a file that is made anew the time of the one before it. */
const seen = async (file: string): Promise<{ readonly number: bigint; readonly writtenAt: number } | null> => await stat(file, { bigint: true }).then(({ ino, mtimeMs }) => ({ number: ino, writtenAt: Number(mtimeMs) }), () => null);

/**
 * A git that is ended in the very moment when it writes down where a branch is, or which files
 * there are, leaves its lock, and then nobody can write there any more. One that was written
 * since then and is still there after a moment is ours. Every other one is left alone.
 */
export async function removeLeftLocks(git: Pick<Git, 'text'>, root: string, { names, since }: { readonly names: readonly string[]; readonly since: number }): Promise<void> {
  const printed = await git.text(root, ['rev-parse', ...names.flatMap((name) => ['--git-path', `${name}.lock`])]);
  if (typeof printed !== 'string') return;
  const locks = printed.trim().split('\n').map((place) => path.resolve(root, place));
  const left = (await Promise.all(locks.map(async (lock) => ({ lock, was: await seen(lock) })))).filter(({ was }) => was !== null && was.writtenAt >= since);
  if (left.length === 0) return;
  await new Promise((resolve) => { setTimeout(resolve, A_MOMENT_MS); });
  await Promise.all(left.map(async ({ lock, was }) => { if ((await seen(lock))?.number === was?.number) await rm(lock, { force: true }); }));
}
