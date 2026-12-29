/** It makes copies of a repository for itself, and they are in there. */
const COPY = /^(.+)[\\/]\.claude[\\/]worktrees[\\/]/u;

/** A copy of the repository it was working in. It finds back there by itself, and the copy may be gone by then. */
export function isOwnCopy(folder: string, before: string): boolean {
  const repository = COPY.exec(folder)?.[1];
  // Windows does not tell a big letter from a small one in a path.
  return repository !== undefined && `${before}\\`.toLowerCase().startsWith(`${repository}\\`.toLowerCase());
}
