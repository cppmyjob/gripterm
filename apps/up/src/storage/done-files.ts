import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { Address, Done, StageTime } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import { type KeptCard, cardAgain, cardAsKept, isCard } from './kept-board';
import { patiently, writeWhole } from './whole-file';

const { record, text, count, listOf } = shape;

/** A line of a file: the card, when it was called done, and how long it was where. */
interface KeptDone extends KeptCard {
  readonly doneAt: number;
  readonly stages: readonly StageTime[];
}
const isMore = record<Pick<KeptDone, 'doneAt' | 'stages'>>({ doneAt: count, stages: listOf(record<StageTime>({ name: text, ms: count, times: count })) });
const isKept = (value: unknown): value is KeptDone => isCard(value) && isMore(value);

const A_MONTH = /^(\d{4}-\d{2})\.jsonl$/u;
/** By the clock of Greenwich: it is the same month wherever the person is when they look for it again. */
const monthOf = (at: number): string => new Date(at).toISOString().slice(0, '2027-01'.length);
const numberOf = ({ card }: Done): number => card.address.number;

const asLine = ({ card, at, stages }: Done): string => JSON.stringify({ doneAt: at, ...cardAsKept(card), stages });
function parsed(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}
const isOf = (numbers: ReadonlySet<number>) => (line: string): boolean => { const { number } = (parsed(line) ?? {}) as { readonly number?: unknown }; return typeof number === 'number' && numbers.has(number); };

interface Around {
  readonly folder: string;
  readonly at: (number: number) => Address;
  /** For the log of the program. */
  readonly journal: (line: string) => void;
  /** For the person. Left out where it is enough that the log says it. */
  readonly complain?: (words: string) => void;
}

/**
 * What the person has called done: a file for each month, and a line in it for each piece of
 * work. Nothing of it goes by itself, for what nobody has written down nobody can have again. So
 * a new line comes behind the others, and only when one goes its month is written anew. A line
 * nobody can read costs that one piece of work, and stays where it is.
 */
export class DoneFiles {
  private readonly _around: Around;
  private readonly _folder: string;
  /** As it lies on the disk. What was not read is not known, and stays there. */
  private readonly _kept = new Map<number, Done>();
  private _last: readonly Done[] = [];

  constructor(around: Around) {
    this._around = around;
    this._folder = path.join(around.folder, 'done');
  }

  /** All there is, from the first month on. */
  public read(): readonly Done[] {
    const months = existsSync(this._folder) ? readdirSync(this._folder).flatMap((name) => A_MONTH.exec(name)?.[1] ?? []).toSorted() : [];
    return months.flatMap((month) => this._readOne(month));
  }

  /** From now on it is this. What could not be written is still to be done the next time. */
  public write(done: readonly Done[]): void {
    if (done === this._last) return;
    const now = new Map(done.map((one) => [numberOf(one), one]));
    const gone = [...this._kept.values()].filter((one) => now.get(numberOf(one)) !== one);
    for (const month of new Set(gone.map(({ at }) => monthOf(at)))) this._erase(month, new Set(gone.filter(({ at }) => monthOf(at) === month).map(numberOf)));
    for (const one of done) if (!this._kept.has(numberOf(one))) this._add(one);
    this._last = done;
  }

  /** Those of them that the disk has not taken yet. */
  public lacks(done: readonly Done[]): readonly Done[] {
    return done.filter((one) => !this._kept.has(numberOf(one)));
  }

  private _fileOf(month: string): string {
    return path.join(this._folder, `${month}.jsonl`);
  }

  private _readOne(month: string): readonly Done[] {
    const lines = this._heldOrLines(month);
    const all = lines.map(parsed).filter(isKept).map(({ doneAt, stages, ...card }): Done => ({ card: cardAgain(card, this._around.at), at: doneAt, stages }));
    if (all.length < lines.length) this._around.journal(`${lines.length - all.length} of ${lines.length} lines of what was done in ${month} cannot be read`);
    for (const one of all) this._kept.set(numberOf(one), one);
    return all;
  }

  /** Somebody may hold the file just now. That costs this month for this once, and neither the others nor the whole program: what was not read is not known here, and so it is never taken for something that has gone. */
  private _heldOrLines(month: string): readonly string[] {
    try {
      return this._linesOf(month);
    } catch (error) {
      const { complain, journal } = this._around;
      (complain ?? journal)(`What was done in ${month} cannot be read now, so it is missing in the list. It was left as it is: ${String(error)}`);
      return [];
    }
  }

  private _linesOf(month: string): readonly string[] {
    return patiently(() => readFileSync(this._fileOf(month), 'utf8')).split('\n').filter((line) => line.trim() !== '');
  }

  private _erase(month: string, numbers: ReadonlySet<number>): void {
    const left = this._linesOf(month).filter((line) => !isOf(numbers)(line));
    writeWhole(this._fileOf(month), left.map((line) => `${line}\n`).join(''));
    for (const number of numbers) this._kept.delete(number);
  }

  /** The last line may have been cut off in the middle, and the new one begins below that. */
  private _add(one: Done): void {
    const file = this._fileOf(monthOf(one.at));
    mkdirSync(this._folder, { recursive: true });
    const isCut = existsSync(file) && !/(?:^|\n)$/u.test(readFileSync(file, 'utf8'));
    appendFileSync(file, `${isCut ? '\n' : ''}${asLine(one)}\n`);
    this._kept.set(numberOf(one), one);
  }
}
