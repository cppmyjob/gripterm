import { closeSync, existsSync, openSync } from 'node:fs';
import path from 'node:path';

const BROWSERS = ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'];
const WHERE_PROGRAMS_ARE = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'];

/** Windows comes with one of these. The window needs its engine and nothing of the person's own browser. */
export function findBrowser(env: Readonly<Record<string, string | undefined>>, exists: (file: string) => boolean = existsSync): string | null {
  const folders = WHERE_PROGRAMS_ARE.map((name) => env[name]).filter((folder) => folder !== undefined);
  return BROWSERS.flatMap((browser) => folders.map((folder) => path.join(folder, browser))).find((file) => exists(file)) ?? null;
}

export interface Profile {
  readonly folder: string;
  /** The window has never been opened with it. */
  readonly fresh: boolean;
}

/** Some browser has its window open with this folder. */
export function inUse(folder: string): boolean {
  const lock = path.join(folder, 'lockfile');
  if (!existsSync(lock)) return false;
  try {
    closeSync(openSync(lock, 'r+'));
    return false;
  } catch {
    return true;
  }
}

/**
 * A folder for the window that nobody is using.
 *
 * A window may have outlived its program. A second one with the same folder would
 * open inside the first, and nobody would know when it is closed.
 */
export function freeProfile(home: string): Profile {
  for (let number = 1; ; number += 1) {
    const folder = path.join(home, number === 1 ? 'window' : `window-${number}`);
    if (!inUse(folder)) return { folder, fresh: !existsSync(folder) };
  }
}

export const windowArguments = (address: string, { folder, fresh }: Profile): readonly string[] => [
  `--app=${address}`,
  `--user-data-dir=${folder}`,
  '--no-first-run',
  '--no-default-browser-check',
  // Otherwise the browser may live on without a window, and the agents with it.
  '--disable-background-mode',
  // The whole screen is in English, so is the question before closing.
  '--lang=en-US',
  '--disable-features=Translate',
  // A window behind another one goes on counting those who wait.
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  ...(fresh ? ['--window-size=1320,860'] : []),
];
