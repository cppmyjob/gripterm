import { createHash } from 'node:crypto';
import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { shape } from '@gripterm/protocol';
import { Memo } from './memo';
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
  /** What it is called when nobody can read one, and when the disk does not take one. */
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
  /** Each is tried again by itself: somebody else may hold the file of one for a while. */
  private readonly _memos = new Map<string, Memo<Thing | null>>();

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
    this._memoOf(key).write(thing);
  }

  public forget(file: string): void {
    const key = keyOf(file);
    if (this._all.delete(key)) this._memoOf(key).write(null);
  }

  /** Nobody tries again after this. */
  public end(): void {
    for (const [key, memo] of this._memos) {
      if (memo.isLate) memo.write(this._all.get(key) ?? null);
      memo.end();
    }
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

  private _memoOf(key: string): Memo<Thing | null> {
    const { complain, words } = this._how;
    const memo = this._memos.get(key) ?? new Memo<Thing | null>(words.unwritten, { write: (thing) => { this._write(nameOf(key), thing); } }, complain);
    this._memos.set(key, memo);
    return memo;
  }

  /** Null when nothing is left of it. */
  private _write(name: string, thing: Thing | null): void {
    const file = path.join(this._how.folder, name);
    if (thing === null) { rmSync(file, { force: true }); return; }
    if (this._closed.has(name)) this._putAside(name);
    writeWhole(file, JSON.stringify(thing), { atOnce: true });
  }
}
