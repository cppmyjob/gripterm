import { type Stats, existsSync, readFileSync, statSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { NotNow } from '@gripterm/core';
import { meaningOf } from '../files/read-file';
import { writeWhole } from './whole-file';

/** A point stands only before the ending: so nobody takes a file that is only half written for one of these. */
const IS_ONE = /^([^.].*)\.json$/iu;
/** Nobody writes so many words about one thing. */
const LARGEST = 300_000;

const strict = new TextDecoder('utf-8', { fatal: true });

/** Something the person has in a file of its own. It is called as the file is. */
interface Own {
  readonly id: string;
  /** Why nobody can read the file now; null when somebody can. */
  readonly wrong: { readonly why: string } | null;
}

interface How<Thing extends Own> {
  readonly folder: string;
  /** What a text says; `before` is what it has said until now. */
  readonly read: (id: string, text: string, before: Thing | undefined) => Thing;
  /** And when nobody can read it. */
  readonly unread: (id: string, why: string, before: Thing | undefined) => Thing;
  /** What is written down of it; null when there is nothing. */
  readonly textOf: (thing: Thing) => string | null;
  readonly order: (one: Thing, other: Thing) => number;
  /** Whether two names would be one file, or nearly so. */
  readonly isSameName: (one: string, other: string) => boolean;
  readonly says: {
    /** Nobody writes over words that the person has not seen. */
    readonly isAnother: string;
    readonly isTaken: string;
    readonly isGone: string;
    readonly isTooLarge: string;
  };
}

interface Known<Thing> {
  /** By this a file is the same as the last time. */
  readonly signs: string;
  readonly thing: Thing;
}

/** A file somebody wants to know about, and what was known of it before. */
interface Asked<Thing> {
  readonly id: string;
  readonly file: string;
  readonly before: Known<Thing> | undefined;
}

const codeOf = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code;
const isMissing = (error: unknown): boolean => codeOf(error) === 'ENOENT';
const signsOf = ({ mtimeMs, ctimeMs, size, ino }: Stats): string => [mtimeMs, ctimeMs, size, ino].join(' ');
/** Without the path: the page may be on another computer. */
const whyNot = (error: unknown): string => meaningOf(codeOf(error)) ?? `This file cannot be opened (${codeOf(error) ?? 'nobody says why'}).`;

/** Moves a file to where the system keeps what was thrown away, or says why not. */
type ToTheBin = (file: string) => Promise<NotNow | null>;

/** What the person has written into a folder, each thing in a file of its own. They may write there by hand, or let an agent do it, whenever they like. */
export class OwnFiles<Thing extends Own> {
  private readonly _how: How<Thing>;
  private _known: ReadonlyMap<string, Known<Thing>> = new Map();
  private _all: readonly Thing[] = [];
  /** So often something was written here. */
  private _writes = 0;
  /** Those whose files are on their way to the bin. Nobody has heard of that yet. */
  private readonly _going = new Map<string, Known<Thing>>();
  /** What was in the files that have gone there, letter by letter: somebody may want one back. */
  private readonly _gone = new Map<Thing, Buffer>();

  constructor(how: How<Thing>) {
    this._how = how;
  }

  /** What lies there now. The very same list when nothing is new. A file nobody can read any more stands as it was before, and so do all of them when nobody can look into the folder. */
  public async look(): Promise<readonly Thing[]> {
    const writes = this._writes;
    const names = await readdir(this._how.folder).catch((error: unknown): readonly string[] | null => (isMissing(error) ? [] : null));
    if (names === null) return this._all;
    const found = await Promise.all(names.map(async (name) => await this._read(name)));
    // What was read before the last word was written is not true any more.
    if (writes !== this._writes) return this._all;
    const there = found.filter((one) => one !== null);
    const known = [...there, ...[...this._going.values()].filter(({ thing: { id } }) => !there.some(({ thing }) => thing.id === id))].toSorted((one, other) => this._how.order(one.thing, other.thing));
    this._known = new Map(known.map((one) => [one.thing.id, one]));
    const all = known.map(({ thing }) => thing);
    if (all.length !== this._all.length || all.some((thing, place) => thing !== this._all[place])) this._all = all;
    return this._all;
  }

  /** Writes down what the person has changed, from what they have seen `before`. Null when it is done, or why not. */
  public keep(before: readonly Thing[], after: readonly Thing[]): string | null {
    if (before === after) return null;
    for (const thing of after) {
      const was = before.find(({ id }) => id === thing.id);
      const text = this._gone.get(thing) ?? this._how.textOf(thing);
      const why = thing === was || text === null ? null : this._write(was, thing, text);
      if (why !== null) return why;
    }
    for (const { id } of before.filter((thing) => !after.some((one) => one.id === thing.id))) {
      this._going.delete(id);
      this._writes += 1;
    }
    this._all = after;
    return null;
  }

  /** Before the person takes one away its file goes to where the system keeps what was thrown away. That may take a second, and as long it stands as it was. Null when it is done. */
  public async takeAway(before: readonly Thing[], after: readonly Thing[], toTheBin: ToTheBin): Promise<string | null> {
    const thing = before.find(({ id }) => !after.some((one) => one.id === id));
    const known = thing === undefined ? undefined : this._known.get(thing.id);
    if (thing === undefined || known === undefined) return null;
    this._going.set(thing.id, known);
    // When it is not taken away after all everybody sees what has become of its file.
    return await this._throwAway(thing, known, toTheBin).finally(() => { setTimeout(() => { this._going.delete(thing.id); }); });
  }

  /** The file as it is written there now, also one that nobody can read. */
  public async textOf(id: string): Promise<NotNow | { readonly path: string; readonly text: string }> {
    if (!this._known.has(id)) return { refused: this._how.says.isGone };
    const file = this._fileOf(id);
    try {
      const read = this._textIn(await readFile(file));
      return 'refused' in read ? read : { path: file, text: read.text };
    } catch (error) {
      return { refused: whyNot(error) };
    }
  }

  private _textIn(bytes: Buffer): NotNow | { readonly text: string } {
    if (bytes.length > LARGEST) return { refused: this._how.says.isTooLarge };
    try {
      return { text: strict.decode(bytes) };
    } catch {
      return { refused: 'This file is not written in UTF-8. Save it so.' };
    }
  }

  private _fileOf(id: string): string {
    return path.join(this._how.folder, `${id}.json`);
  }

  private async _throwAway(thing: Thing, known: Known<Thing>, toTheBin: ToTheBin): Promise<string | null> {
    const file = this._fileOf(thing.id);
    try {
      const bytes = readFileSync(file);
      if (known.thing !== thing || signsOf(statSync(file)) !== known.signs) return this._how.says.isAnother;
      const why = await toTheBin(file);
      if (why === null) this._gone.set(thing, bytes);
      return why?.refused ?? null;
    } catch (error) {
      // Somebody else has thrown it away already.
      return isMissing(error) ? null : whyNot(error);
    }
  }

  private _write(was: Thing | undefined, thing: Thing, text: Buffer | string): string | null {
    const [file, known] = [this._fileOf(thing.id), this._known.get(thing.id)];
    try {
      if (was === undefined && existsSync(file)) return this._how.says.isTaken;
      if (was !== undefined && (known?.thing !== was || signsOf(statSync(file)) !== known.signs)) return this._how.says.isAnother;
      writeWhole(file, text);
      this._writes += 1;
      this._known = new Map([...this._known, [thing.id, { signs: signsOf(statSync(file)), thing }]]);
      return null;
    } catch (error) {
      return whyNot(error);
    }
  }

  private _before(id: string): Known<Thing> | undefined {
    return [...this._known.values()].find(({ thing }) => this._how.isSameName(thing.id, id));
  }

  private async _read(name: string): Promise<Known<Thing> | null> {
    const id = IS_ONE.exec(name)?.[1];
    if (id === undefined) return null;
    const asked = { id, file: path.join(this._how.folder, name), before: this._before(id) };
    try {
      return await this._readNow(asked);
    } catch (error) {
      return isMissing(error) ? null : this._held(asked, error);
    }
  }

  /** Somebody may hold it for a moment, so it is tried again. It is said once. */
  private _held({ id, before }: Asked<Thing>, error: unknown): Known<Thing> {
    const thing = this._how.unread(id, whyNot(error), before?.thing);
    return before !== undefined && before.thing.wrong?.why === thing.wrong?.why ? before : { signs: '', thing };
  }

  /** It is not opened again as long as it is the same. */
  private async _readNow({ id, file, before }: Asked<Thing>): Promise<Known<Thing> | null> {
    const about = await stat(file);
    if (!about.isFile()) return null;
    const signs = signsOf(about);
    if (before?.signs === signs && before.thing.id === id) return before;
    const read = this._textIn(await readFile(file));
    return { signs, thing: 'refused' in read ? this._how.unread(id, read.refused, before?.thing) : this._how.read(id, read.text, before?.thing) };
  }
}
