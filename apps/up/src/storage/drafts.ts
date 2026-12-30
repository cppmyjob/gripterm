import { createHash } from 'node:crypto';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { type Draft, isDraft } from '@gripterm/protocol';
import { readKept, writeWhole } from './whole-file';

/** Windows does not tell large letters from small ones in a path. */
const keyOf = (file: string): string => file.toLowerCase();
/** A path is no name for a file, and so many signs of its print are enough to tell it from all others. */
const SIGNS = 32;
const nameOf = (key: string): string => `${createHash('sha256').update(key).digest('hex').slice(0, SIGNS)}.json`;
/** Not one that was put aside, or is only half written. */
const IS_ONE = /^[\da-f]+\.json$/u;

/**
 * What somebody has written into files and not saved. It outlives the page, which may be loaded
 * again at any moment, and in a small file of its own also a fall of the program or of the power.
 */
export class Drafts {
  private readonly _folder: string;
  private readonly _complain: (words: string) => void;
  private readonly _all: Map<string, Draft>;
  private _isSaid = false;

  constructor(folder: string, complain: (words: string) => void) {
    this._folder = path.join(folder, 'drafts');
    this._complain = complain;
    this._all = new Map(this._read().map((draft) => [keyOf(draft.path), draft]));
  }

  public get all(): readonly Draft[] {
    return [...this._all.values()];
  }

  public of(file: string): Draft | undefined {
    return this._all.get(keyOf(file));
  }

  public keep(draft: Draft): void {
    const key = keyOf(draft.path);
    this._all.set(key, draft);
    this._onDisk(() => { writeWhole(path.join(this._folder, nameOf(key)), JSON.stringify(draft), { atOnce: true }); });
  }

  /** It is saved, or taken back. */
  public forget(file: string): void {
    const key = keyOf(file);
    if (this._all.delete(key)) this._onDisk(() => { rmSync(path.join(this._folder, nameOf(key)), { force: true }); });
  }

  private _read(): readonly Draft[] {
    if (!existsSync(this._folder)) return [];
    return readdirSync(this._folder).filter((name) => IS_ONE.test(name)).flatMap((name) => {
      const { kept, putAside } = this._readOne(path.join(this._folder, name));
      if (putAside !== null) this._complain(`What was written into a file and not saved could not be read. It was put aside: ${putAside}`);
      return kept === null ? [] : [kept];
    });
  }

  private _readOne(file: string): ReturnType<typeof readKept<Draft>> {
    try {
      return readKept(file, isDraft, Date.now());
    } catch {
      // Somebody holds it, and it stays where it is.
      return { kept: null, putAside: null };
    }
  }

  /** A disk that refuses must not cost more than what is on it. */
  private _onDisk(change: () => void): void {
    try {
      change();
      this._isSaid = false;
    } catch (error) {
      if (!this._isSaid) this._complain(`What is written into a file and not saved is not on the disk, and would be lost with the program: ${String(error)}`);
      this._isSaid = true;
    }
  }
}
