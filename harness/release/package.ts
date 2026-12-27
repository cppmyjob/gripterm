/** Whether a push releases a version: it does when it changes the number, and only then. `before` is null when nobody knows what was there. */
export const releases = (before: string | null, now: string): boolean => before !== null && before !== now;

/** npm takes a version only from the repository its package names, and compares the address letter by letter. Null when it is right. */
export function wrongAddress(address: string | undefined, repository: string): string | null {
  const right = `git+${repository}.git`;
  return address === right ? null : `The package says it comes from ${address ?? 'nowhere'}, and npm would take it only with ${right}`;
}
