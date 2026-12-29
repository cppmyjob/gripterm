import { closeSync, existsSync, openSync, readFileSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { writeWhole } from '../storage/whole-file';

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
    const folder = path.join(home, number === 1 ? 'browser' : `browser-${number}`);
    if (!inUse(folder)) return { folder, fresh: !existsSync(folder) };
  }
}

/** Where the first windows were. */
const FIRST_FOLDERS = /^window(?:-\d+)?$/u;
/** Every browser of this family writes it into its folder. A folder of the person may have the same name, and nothing like this inside. */
const MARK_OF_THE_BROWSER = 'Local State';

/** The mark goes last. What could not go this time is found again by it. */
async function throwAway(folder: string): Promise<void> {
  const inside = (await readdir(folder)).filter((name) => name !== MARK_OF_THE_BROWSER);
  await Promise.all(inside.map(async (name) => { await rm(path.join(folder, name), { recursive: true, force: true }); }));
  await rm(folder, { recursive: true, force: true });
}

/**
 * Throws away the folders where the browser had signed in by itself, and tells which. It never
 * leaves an account again, whatever it is told later, and beside it lies what it fetched of the
 * person.
 */
// WORKAROUND(until 2027-03-31): by then nobody has a window from before 2026-12-28.
export async function forgetTheAccount(home: string): Promise<readonly string[]> {
  const names = await readdir(home).catch(() => []);
  const left = names.filter((name) => FIRST_FOLDERS.test(name) && existsSync(path.join(home, name, MARK_OF_THE_BROWSER)) && !inUse(path.join(home, name)));
  // What cannot go now goes the next time.
  const gone = await Promise.all(left.map(async (name) => await throwAway(path.join(home, name)).then(() => [name], () => [])));
  return gone.flat();
}

/** Our page on any port. Nobody else is ever opened with this folder. */
const OUR_PAGE = 'http://127.0.0.1,*';
const MAY_READ_WHAT_WAS_COPIED = ['profile', 'content_settings', 'exceptions', 'clipboard', OUR_PAGE];
const YES = { setting: 1 };
const PLACES = ['browser', 'app_window_placement'];
/** The browser writes down where a window stood by the name of its page, and takes every point in that for a step further in. When it opens the window it looks for the whole name. */
const LOOKED_FOR = '127.0.0.1_/';
const [WRITTEN = '', ...FURTHER_IN] = LOOKED_FOR.split('.');

type Tree = Readonly<Record<string, unknown>>;

/** What stands there in the tree, or nothing. */
const leafOf = (tree: unknown, way: readonly string[]): unknown => way.reduce((branch, name) => (branch as Tree | null | undefined)?.[name], tree);

/** The same tree with one more leaf. */
function grown(tree: unknown, [name, ...rest]: readonly string[], leaf: unknown): unknown {
  if (name === undefined) return leaf;
  const branches = (tree ?? {}) as Tree;
  return { ...branches, [name]: grown(branches[name], rest, leaf) };
}

/** The place of our window under the name the browser looks for. It is moved and not copied: a browser that does it right one day must not find an old one. */
function withItsPlace(tree: unknown): unknown {
  const { [WRITTEN]: ours, ...others } = (leafOf(tree, PLACES) ?? {}) as Tree;
  const place = leafOf(ours, FURTHER_IN);
  return place === undefined ? tree : grown(tree, PLACES, { ...others, [LOOKED_FOR]: place });
}

/**
 * Tells the browser what it would not know by itself. Our page may paste: it remembers a yes
 * for an address, and ours has another port at every start, so it would ask every time. And
 * the window stands where the person has closed it.
 */
export function prepare(folder: string): void {
  const file = path.join(folder, 'Default', 'Preferences');
  try {
    const before: unknown = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    writeWhole(file, JSON.stringify(grown(withItsPlace(before), MAY_READ_WHAT_WAS_COPIED, YES)));
  } catch {
    // It is the file of the browser. When it cannot be read or written, the browser asks, and the window has its usual size.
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
  // A new folder is a new person to the browser: it would sign in with the account of Windows and fetch what it knows of them.
  '--disable-features=Translate,msImplicitSignin',
  '--disable-sync',
  // A window behind another one goes on counting those who wait.
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  ...(fresh ? ['--window-size=1320,860'] : []),
];
