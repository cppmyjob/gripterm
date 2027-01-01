import { type Stats, existsSync, readFileSync, statSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { type Lane, type NotNow, asFile, inFolderOrder, isSameName, laneOf } from '@gripterm/core';
import { meaningOf } from '../files/read-file';
import { writeWhole } from '../storage/whole-file';

/** A point stands only before the ending: so nobody takes a file that is only half written for one of these. */
const IS_ONE = /^([^.].*)\.json$/iu;
/** Nobody writes so many words about 24 stages. */
const LARGEST = 300_000;
/** Nobody writes over words that the person has not seen. */
const IS_ANOTHER = 'This file was changed meanwhile. The board shows it now: do it once more.';
const IS_TAKEN = 'There is a file with this name already. The board shows it now: do it once more.';

const strict = new TextDecoder('utf-8', { fatal: true });

interface Known {
  /** By this a file is the same as the last time. */
  readonly signs: string;
  readonly lane: Lane;
}

/** A file somebody wants to know about, and what was known of it before. */
interface Asked {
  readonly id: string;
  readonly file: string;
  readonly before: Known | undefined;
}

const codeOf = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code;
const isMissing = (error: unknown): boolean => codeOf(error) === 'ENOENT';
const signsOf = ({ mtimeMs, ctimeMs, size, ino }: Stats): string => [mtimeMs, ctimeMs, size, ino].join(' ');
const unread = ({ id, before }: Asked, why: string): Lane => ({ id, workflow: before?.lane.workflow ?? null, wrong: { why, line: null } });

function textIn(bytes: Buffer): NotNow | { readonly text: string } {
  if (bytes.length > LARGEST) return { refused: 'This file is too large for a workflow.' };
  try {
    return { text: strict.decode(bytes) };
  } catch {
    return { refused: 'This file is not written in UTF-8. Save it so.' };
  }
}

function laneFrom(asked: Asked, bytes: Buffer): Lane {
  const read = textIn(bytes);
  return 'refused' in read ? unread(asked, read.refused) : laneOf(asked.id, read.text, asked.before?.lane);
}

/** Without the path: the page may be on another computer. */
const whyNot = (error: unknown): string => meaningOf(codeOf(error)) ?? `This file cannot be opened (${codeOf(error) ?? 'nobody says why'}).`;

/** Somebody may hold it for a moment, so it is tried again. It is said once. */
function held(asked: Asked, error: unknown): Known {
  const lane = unread(asked, whyNot(error));
  return asked.before !== undefined && asked.before.lane.wrong?.why === lane.wrong?.why ? asked.before : { signs: '', lane };
}

/** Moves a file to where the system keeps what was thrown away, or says why not. */
type ToTheBin = (file: string) => Promise<NotNow | null>;

/** The workflows of the person, each in a file of its own. They may write there by hand, or let an agent do it, whenever they like. */
export class WorkflowFiles {
  private readonly _folder: string;
  private _known: ReadonlyMap<string, Known> = new Map();
  private _lanes: readonly Lane[] = [];
  /** So often something was written here. */
  private _writes = 0;
  /** Those whose files are on their way to the bin. The board has not heard of that yet. */
  private readonly _going = new Map<string, Known>();
  /** What was in the files that have gone there, letter by letter: somebody may want one back. */
  private readonly _gone = new Map<Lane, Buffer>();

  constructor(data: string) {
    this._folder = path.join(data, 'workflows');
  }

  /** What lies there now. The very same list when nothing is new. A file nobody can read any more stands as it was before, and so do all of them when nobody can look into the folder. */
  public async look(): Promise<readonly Lane[]> {
    const writes = this._writes;
    const names = await readdir(this._folder).catch((error: unknown): readonly string[] | null => (isMissing(error) ? [] : null));
    if (names === null) return this._lanes;
    const found = await Promise.all(names.map(async (name) => await this._read(name)));
    // What was read before the last word was written is not true any more.
    if (writes !== this._writes) return this._lanes;
    const there = found.filter((one) => one !== null);
    const known = [...there, ...[...this._going.values()].filter(({ lane: { id } }) => !there.some(({ lane }) => lane.id === id))].toSorted((one, other) => inFolderOrder(one.lane, other.lane));
    this._known = new Map(known.map((one) => [one.lane.id, one]));
    const lanes = known.map(({ lane }) => lane);
    if (lanes.length !== this._lanes.length || lanes.some((lane, place) => lane !== this._lanes[place])) this._lanes = lanes;
    return this._lanes;
  }

  /** Writes down what the person has changed on the board, from what they have seen there `before`. Null when it is done, or why not. */
  public keep(before: readonly Lane[], after: readonly Lane[]): string | null {
    if (before === after) return null;
    for (const lane of after) {
      const was = before.find(({ id }) => id === lane.id);
      const text = this._gone.get(lane) ?? (lane.workflow === null ? null : asFile(lane.workflow));
      const why = lane === was || text === null ? null : this._write(was, lane, text);
      if (why !== null) return why;
    }
    for (const { id } of before.filter((lane) => !after.some((one) => one.id === lane.id))) {
      this._going.delete(id);
      this._writes += 1;
    }
    this._lanes = after;
    return null;
  }

  /** Before the person takes a workflow off the board its file goes to where the system keeps what was thrown away. That may take a second, and as long the lane stands as it was. Null when it is done, or why not. */
  public async takeAway(before: readonly Lane[], after: readonly Lane[], toTheBin: ToTheBin): Promise<string | null> {
    const lane = before.find(({ id }) => !after.some((one) => one.id === id));
    const known = lane === undefined ? undefined : this._known.get(lane.id);
    if (lane === undefined || known === undefined) return null;
    this._going.set(lane.id, known);
    // When it is not taken off after all the board sees what has become of its file.
    return await this._throwAway(lane, known, toTheBin).finally(() => { setTimeout(() => { this._going.delete(lane.id); }); });
  }

  /** The file as it is written there now, also one that nobody can read as a workflow. */
  public async textOf(id: string): Promise<NotNow | { readonly path: string; readonly text: string }> {
    if (!this._known.has(id)) return { refused: 'This workflow is not here any more.' };
    const file = this._fileOf(id);
    try {
      const read = textIn(await readFile(file));
      return 'refused' in read ? read : { path: file, text: read.text };
    } catch (error) {
      return { refused: whyNot(error) };
    }
  }

  private _fileOf(id: string): string {
    return path.join(this._folder, `${id}.json`);
  }

  private async _throwAway(lane: Lane, known: Known, toTheBin: ToTheBin): Promise<string | null> {
    const file = this._fileOf(lane.id);
    try {
      const bytes = readFileSync(file);
      if (known.lane !== lane || signsOf(statSync(file)) !== known.signs) return IS_ANOTHER;
      const why = await toTheBin(file);
      if (why === null) this._gone.set(lane, bytes);
      return why?.refused ?? null;
    } catch (error) {
      // Somebody else has thrown it away already.
      return isMissing(error) ? null : whyNot(error);
    }
  }

  private _write(was: Lane | undefined, lane: Lane, text: Buffer | string): string | null {
    const [file, known] = [this._fileOf(lane.id), this._known.get(lane.id)];
    try {
      if (was === undefined && existsSync(file)) return IS_TAKEN;
      if (was !== undefined && (known?.lane !== was || signsOf(statSync(file)) !== known.signs)) return IS_ANOTHER;
      writeWhole(file, text);
      this._writes += 1;
      this._known = new Map([...this._known, [lane.id, { signs: signsOf(statSync(file)), lane }]]);
      return null;
    } catch (error) {
      return whyNot(error);
    }
  }

  private _before(id: string): Known | undefined {
    return [...this._known.values()].find(({ lane }) => isSameName(lane.id, id));
  }

  private async _read(name: string): Promise<Known | null> {
    const id = IS_ONE.exec(name)?.[1];
    if (id === undefined) return null;
    const asked = { id, file: path.join(this._folder, name), before: this._before(id) };
    try {
      return await this._readNow(asked);
    } catch (error) {
      return isMissing(error) ? null : held(asked, error);
    }
  }

  /** It is not opened again as long as it is the same. */
  private async _readNow(asked: Asked): Promise<Known | null> {
    const { id, file, before } = asked;
    const about = await stat(file);
    if (!about.isFile()) return null;
    const signs = signsOf(about);
    return before?.signs === signs && before.lane.id === id ? before : { signs, lane: laneFrom(asked, await readFile(file)) };
  }
}
