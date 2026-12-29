import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { type Address, type Desk, NO_PLACES, type Places, type Visited } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import { readKept, writeWhole } from './whole-file';

const VERSION = 1;
/** Without its list a machine cannot know which numbers it has given. It counts on from the seconds of the clock, far beyond any of them. */
const SECOND = 1000;

interface KeptTerminal {
  readonly number: number;
  readonly name: string;
  readonly agent: string;
  readonly folder: string;
  readonly conversation: string | null;
  /** Its program was running, so it is started again the next time. */
  readonly running: boolean;
  /** Left out when there are none, and by every program that did not know them. */
  readonly places?: Places | undefined;
}
interface Kept {
  readonly version: number;
  readonly nextNumber: number;
  readonly terminals: readonly KeptTerminal[];
  /** Left out by every program that did not know it. */
  readonly visited?: readonly Visited[] | undefined;
}

const { record, text, count, whole, orNull, orMissing, yesOrNo, listOf } = shape;
const isPlaces = record<Places>({ added: listOf(text), found: listOf(text), dropped: listOf(text), unseen: orMissing(listOf(text)) });
const isList = record<Kept>({
  version: whole,
  nextNumber: count,
  terminals: listOf(record<KeptTerminal>({ number: count, name: text, agent: text, folder: text, conversation: orNull(text), running: yesOrNo, places: orMissing(isPlaces) })),
  visited: orMissing(listOf(record<Visited>({ folder: text, at: orNull(count) }))),
});
const isKept = (value: unknown): value is Kept => isList(value) && value.version === VERSION;

const isEmpty = ({ added, found, dropped }: Places = NO_PLACES): boolean => added.length + found.length + dropped.length === 0;

const written = ({ nextNumber, terminals, visited }: Desk): string => {
  const kept: Kept = {
    version: VERSION,
    nextNumber,
    terminals: terminals.map(({ address, name, agent, folder, places, conversation, state }) => ({
      number: address.number, name, agent, folder, conversation: conversation?.id ?? null, running: state.kind !== 'stopped', ...(isEmpty(places) ? {} : { places }),
    })),
    ...(visited === undefined ? {} : { visited }),
  };
  return `${JSON.stringify(kept, null, 2)}\n`;
};

export interface Remembered {
  readonly desk: Desk;
  /** Those whose programs were running when the list was written. */
  readonly running: readonly Address[];
  /** Where a list that could not be read lies now; null when there was none. */
  readonly putAside: string | null;
}

/** The list of terminals on the disk. */
export class DeskFile {
  private readonly _file: string;
  private readonly _machineFile: string;
  private readonly _machineName: string;
  private _last = '';

  constructor(folder: string, machineName: string) {
    this._file = path.join(folder, 'desk.json');
    // Apart from the list, so that a broken list does not make another machine of this one.
    this._machineFile = path.join(folder, 'machine');
    this._machineName = machineName;
  }

  public read(now: number): Remembered {
    const { id: machine, fresh } = this._machine();
    const { kept, putAside } = readKept(this._file, isKept, now);
    const { nextNumber, terminals, visited }: Omit<Kept, 'version'> = kept ?? { nextNumber: fresh ? 1 : Math.ceil(now / SECOND), terminals: [] };
    const at = (number: number): Address => ({ machine, number });
    return {
      desk: {
        machine: { id: machine, name: this._machineName },
        nextNumber,
        terminals: terminals.map(({ number, name, agent, folder, places, conversation }) => ({
          address: at(number), name, agent, folder, state: { kind: 'stopped', code: null, why: null }, since: now, conversation: conversation === null ? null : { id: conversation }, ...(places === undefined ? {} : { places }),
        })),
        ...(visited === undefined ? {} : { visited }),
      },
      running: terminals.filter(({ running }) => running).map(({ number }) => at(number)),
      putAside,
    };
  }

  /** Writes only what is worth remembering: a state that comes and goes is not. */
  public write(desk: Desk): void {
    const next = written(desk);
    if (next === this._last) return;
    writeWhole(this._file, next);
    this._last = next;
  }

  private _machine(): { readonly id: string; readonly fresh: boolean } {
    if (existsSync(this._machineFile)) return { id: readFileSync(this._machineFile, 'utf8').trim(), fresh: false };
    const id = randomUUID();
    writeWhole(this._machineFile, `${id}\n`);
    return { id, fresh: true };
  }
}
