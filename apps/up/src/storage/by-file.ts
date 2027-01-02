import { createHash } from 'node:crypto';
import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { shape } from '@gripterm/protocol';
import { patiently, readKept, unreadable, writeWhole } from './whole-file';

/** Windows does not tell large letters from small ones in a path. */
const keyOf = (file: string): string => file.toLowerCase();
/** A path is no name for a file, and so many signs of its print are enough to tell it from all others. */
const SIGNS = 32;
const nameOf = (key: string): string => `${createHash('sha256').update(key).digest('hex').slice(0, SIGNS)}.json`;
/** Not one that was put aside, or is only half written. */
const IS_ONE = /^[\da-f]+\.json$/u;

interface How<Thing> {
  readonly folder: string;
  readonly isOne: shape.Check<Thing>;
  readonly complain: (words: string) => void;
  /** What is said of one that nobody can read, and when the disk does not take one. */
  readonly words: { readonly unread: string; readonly unwritten: string };
}

/**
 * Something the person has written about their files, in a small file of its own for each of
 * them. It outlives the page, which may be loaded again at any moment, and also a fall of the
 * program or of the power.
 */
export class ByFile<Thing extends { readonly path: string }> {
  private readonly _how: How<Thing>;
  private readonly _all: Map<string, Thing>;
  /** Those that nobody could open. They are on the disk still, and nobody knows what they are about. */
  private readonly _closed = new Set<string>();
  private _isSaid = false;

  constructor(how: How<Thing>) {
    this._how = how;
    this._all = new Map(this._read().map((thing) => [keyOf(thing.path), thing]));
  }

  public get all(): readonly Thing[] {
    return [...this._all.values()];
  }

  public of(file: string): Thing | undefined {
    return this._all.get(keyOf(file));
  }

  public keep(thing: Thing): void {
    const key = keyOf(thing.path);
    this._all.set(key, thing);
    this._onDisk(() => {
      if (this._closed.has(nameOf(key))) this._putAside(nameOf(key));
      writeWhole(path.join(this._how.folder, nameOf(key)), JSON.stringify(thing), { atOnce: true });
    });
  }

  public forget(file: string): void {
    const key = keyOf(file);
    if (this._all.delete(key)) this._onDisk(() => { rmSync(path.join(this._how.folder, nameOf(key)), { force: true }); });
  }

  private _read(): readonly Thing[] {
    const { folder, complain, words } = this._how;
    if (!existsSync(folder)) return [];
    return readdirSync(folder).filter((name) => IS_ONE.test(name)).flatMap((name) => {
      const { kept, putAside } = this._readOne(name);
      if (putAside !== null) complain(`${words.unread} could not be read. It was put aside: ${putAside}`);
      return kept === null ? [] : [kept];
    });
  }

  private _readOne(name: string): ReturnType<typeof readKept<Thing>> {
    const { folder, isOne, complain, words } = this._how;
    try {
      return patiently(() => readKept(path.join(folder, name), isOne, Date.now()));
    } catch {
      this._closed.add(name);
      complain(`${words.unread} cannot be opened now, so it is missing. It was left as it is: ${path.join(folder, name)}`);
      return { kept: null, putAside: null };
    }
  }

  /** Something new comes into its place, and nobody has seen what was there. */
  private _putAside(name: string): void {
    const file = path.join(this._how.folder, name);
    const aside = unreadable(file, Date.now());
    if (existsSync(file)) {
      renameSync(file, aside);
      this._how.complain(`There is something new in the place of it. What was there before was put aside: ${aside}`);
    }
    this._closed.delete(name);
  }

  /** A disk that refuses must not cost more than what is on it. */
  private _onDisk(change: () => void): void {
    const { complain, words } = this._how;
    try {
      change();
      this._isSaid = false;
    } catch (error) {
      if (!this._isSaid) complain(`${words.unwritten} is not on the disk, and would be lost with the program: ${String(error)}`);
      this._isSaid = true;
    }
  }
}
