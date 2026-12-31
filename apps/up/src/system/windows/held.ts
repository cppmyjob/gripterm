import { closeSync, existsSync, openSync } from 'node:fs';
import path from 'node:path';

const BROWSERS = ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'];
const WHERE_PROGRAMS_ARE = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'];
/** The part of the terminal library that runs in every terminal. */
const LIBRARY = 'node_modules/node-pty/prebuilds/win32-x64/conpty.node';

/** Windows comes with one of these. The window needs its engine and nothing of the person's own browser. */
export function findBrowser(env: Readonly<Record<string, string | undefined>>, exists: (file: string) => boolean = existsSync): string | null {
  const folders = WHERE_PROGRAMS_ARE.map((name) => env[name]).filter((folder) => folder !== undefined);
  return BROWSERS.flatMap((browser) => folders.map((folder) => path.join(folder, browser))).find((file) => exists(file)) ?? null;
}

/** Why nobody can open this file for writing now; null when somebody can. Windows does not let go of one as long as a program needs it. */
function whyHeld(file: string): string | null {
  try {
    closeSync(openSync(file, 'r+'));
    return null;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? 'unknown';
  }
}

export function holdsProfile(folder: string): boolean {
  const lock = path.join(folder, 'lockfile');
  return existsSync(lock) && whyHeld(lock) !== null;
}

export const runsTerminals = (program: string): boolean => whyHeld(path.join(program, LIBRARY)) === 'EBUSY';
