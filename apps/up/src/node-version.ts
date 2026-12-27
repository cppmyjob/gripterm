const OLDEST = 22;

/** Why the program cannot run on this Node, for the person who has started it; null when it can. */
export function tooOld(version: string): string | null {
  if (Number(version.split('.')[0]) >= OLDEST) return null;
  return `Gripterm needs Node ${OLDEST} or newer, and this is Node ${version}. Get a newer one at https://nodejs.org and try again.`;
}
