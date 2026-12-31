import { execFileSync } from 'node:child_process';
import { existsSync, readlinkSync } from 'node:fs';
import path from 'node:path';

const BROWSERS = ['Google Chrome.app/Contents/MacOS/Google Chrome', 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge'];
/** What keeps the terminals of one copy of the program. */
const KEEPER = 'keeper.mjs';

/** A Mac comes with none of these. The window needs its engine and nothing of the person's own browser. */
export function findBrowser({ HOME: home }: Readonly<Record<string, string | undefined>>, exists: (file: string) => boolean = existsSync): string | null {
  const folders = ['/Applications', ...(home === undefined ? [] : [path.posix.join(home, 'Applications')])];
  return BROWSERS.flatMap((browser) => folders.map((folder) => path.posix.join(folder, browser))).find((file) => exists(file)) ?? null;
}

/** What the Mac says of its programs; nothing when it says no. */
function ps(...words: readonly string[]): string {
  try {
    return execFileSync('/bin/ps', words, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}

/** The browser leaves its number in the folder, also when it has gone. Then nobody has that number, or somebody else does. */
export function holdsProfile(folder: string): boolean {
  try {
    const pid = readlinkSync(path.join(folder, 'SingletonLock')).split('-').at(-1) ?? '';
    return /^\d+$/u.test(pid) && ps('-p', pid, '-o', 'command=').includes(folder);
  } catch {
    return false;
  }
}

export const runsTerminals = (program: string): boolean => ps('-axo', 'command=').split('\n').some((row) => row.includes(path.join(program, KEEPER)));
