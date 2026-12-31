import { type Stats, statSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { type Lane, asFile, isSameName, laneOf } from '@gripterm/core';
import { meaningOf } from '../files/read-file';
import { writeWhole } from '../storage/whole-file';

/** A point stands only before the ending: so nobody takes a file that is only half written for one of these. */
const IS_ONE = /^([^.].*)\.json$/iu;
/** Nobody writes so many words about 24 stages. */
const LARGEST = 300_000;
/** Nobody writes over words that the person has not seen. */
const IS_ANOTHER = 'This file was changed meanwhile. The board shows it now: do it once more.';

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

function decoded(bytes: Buffer): string | null {
  try {
    return strict.decode(bytes);
  } catch {
    return null;
  }
}

function laneFrom(asked: Asked, bytes: Buffer): Lane {
  if (bytes.length > LARGEST) return unread(asked, 'This file is too large for a workflow.');
  const text = decoded(bytes);
  return text === null ? unread(asked, 'This file is not written in UTF-8. Save it so.') : laneOf(asked.id, text, asked.before?.lane);
}

/** Without the path: the page may be on another computer. */
const whyNot = (error: unknown): string => meaningOf(codeOf(error)) ?? `This file cannot be opened (${codeOf(error) ?? 'nobody says why'}).`;

/** Somebody may hold it for a moment, so it is tried again. It is said once. */
function held(asked: Asked, error: unknown): Known {
  const lane = unread(asked, whyNot(error));
  return asked.before !== undefined && asked.before.lane.wrong?.why === lane.wrong?.why ? asked.before : { signs: '', lane };
}

/** The workflows of the person, each in a file of its own. They may write there by hand, or let an agent do it, whenever they like. */
export class WorkflowFiles {
  private readonly _folder: string;
  private _known: ReadonlyMap<string, Known> = new Map();
  private _lanes: readonly Lane[] = [];
  /** So often something was written here. */
  private _writes = 0;

  constructor(data: string) {
    this._folder = path.join(data, 'workflows');
  }

  /** What lies there now. The very same list when nothing is new. A file nobody can read any more stands as it was before, and so do all of them when nobody can look into the folder. */
  public async look(): Promise<readonly Lane[]> {
    const writes = this._writes;
    const names = await readdir(this._folder).catch((error: unknown): readonly string[] | null => (isMissing(error) ? [] : null));
    if (names === null) return this._lanes;
    const found = await Promise.all(names.toSorted((one, other) => one.localeCompare(other, 'en')).map(async (name) => await this._read(name)));
    // What was read before the last word was written is not true any more.
    if (writes !== this._writes) return this._lanes;
    const known = found.filter((one) => one !== null);
    this._known = new Map(known.map((one) => [one.lane.id, one]));
    const lanes = known.map(({ lane }) => lane);
    if (lanes.length !== this._lanes.length || lanes.some((lane, place) => lane !== this._lanes[place])) this._lanes = lanes;
    return this._lanes;
  }

  /** Writes down what the person has changed on the board, from what they have seen there `before`. Null when it is done, or why not. */
  public keep(before: readonly Lane[], after: readonly Lane[]): string | null {
    for (const lane of after) {
      const was = before.find(({ id }) => id === lane.id);
      const why = lane === was || lane.workflow === null ? null : this._write(was, lane, asFile(lane.workflow));
      if (why !== null) return why;
    }
    this._lanes = after;
    return null;
  }

  private _write(was: Lane | undefined, lane: Lane, text: string): string | null {
    const [file, known] = [path.join(this._folder, `${lane.id}.json`), this._known.get(lane.id)];
    try {
      if (known?.lane !== was || signsOf(statSync(file)) !== known?.signs) return IS_ANOTHER;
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
