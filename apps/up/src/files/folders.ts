import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Entry, Listed } from '@gripterm/protocol';
import type { Git } from '../git/git';
import type { Reach } from './reach';

/** Nobody reads a longer list, and there is a search by name. */
export const MOST_ENTRIES = 1000;
/** What keeps the versions keeps them for itself, and what a system leaves behind is nobody's file. An editor hides the same ones. */
const HIDDEN: ReadonlySet<string> = new Set(['.git', '.hg', '.svn', '.DS_Store', 'Thumbs.db']);
/** Nine comes before ten, and large letters stand among small ones. */
const asCounted = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
/** What git leaves out may change: somebody writes into its list. */
const KNOWN_FOR_MS = 60_000;

const isThere = async (file: string): Promise<boolean> => await stat(file).then(() => true, () => false);

/** What lies in the folders somebody has opened. They are read again and again, so git is only asked about what is new. */
export class Folders {
  private readonly _git: Git;
  private readonly _reach: Reach;
  /** What git leaves out, by the folder. */
  private readonly _ignored = new Map<string, { readonly at: number; readonly asked: ReadonlySet<string>; readonly left: ReadonlySet<string> }>();

  constructor(git: Git, reach: Reach) {
    this._git = git;
    this._reach = reach;
  }

  public async list(folder: string): Promise<Listed> {
    const none = { path: folder, entries: [], inAll: 0 };
    if (!await this._reach.allows(folder)) return { ...none, trouble: 'Gripterm does not look there.' };
    const found = await readdir(folder, { withFileTypes: true }).catch(() => null);
    if (found === null) return { ...none, trouble: 'This folder is not there any more.' };
    const all = await Promise.all(found.filter(({ name }) => !HIDDEN.has(name)).map(async (entry) => ({
      name: entry.name,
      // One that leads somewhere else is what it leads to.
      isFolder: entry.isSymbolicLink() ? await stat(path.join(folder, entry.name)).then((there) => there.isDirectory(), () => false) : entry.isDirectory(),
    })));
    const shown = all.sort((one, other) => Number(other.isFolder) - Number(one.isFolder) || asCounted.compare(one.name, other.name)).slice(0, MOST_ENTRIES);
    const left = await this._leftOut(folder, shown.map(({ name }) => name));
    const entries = await Promise.all(shown.map(async ({ name, isFolder }): Promise<Entry> => ({ name, isFolder, isIgnored: left.has(name), isRepository: isFolder && await isThere(path.join(folder, name, '.git')) })));
    return { path: folder, entries, inAll: all.length, trouble: null };
  }

  /** Those that git leaves out. None when the folder belongs to no repository: git says so, and it does not matter here. */
  private async _leftOut(folder: string, names: readonly string[]): Promise<ReadonlySet<string>> {
    const before = this._ignored.get(folder);
    const known = before !== undefined && Date.now() - before.at < KNOWN_FOR_MS ? before : { at: Date.now(), asked: new Set<string>(), left: new Set<string>() };
    const fresh = names.filter((name) => !known.asked.has(name));
    if (fresh.length === 0) return known.left;
    const printed = await this._git.text(folder, ['check-ignore', '-z', '--stdin'], { text: fresh.join('\0') });
    const left = new Set([...known.left, ...(typeof printed === 'string' ? printed.split('\0') : [])]);
    this._ignored.set(folder, { at: known.at, asked: new Set([...known.asked, ...fresh]), left });
    return left;
  }
}
