import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import type { Address, Desk } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import { writeWhole } from './whole-file';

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
}
interface Kept {
  readonly version: number;
  readonly nextNumber: number;
  readonly terminals: readonly KeptTerminal[];
}

const { record, text, count, whole, orNull, yesOrNo, listOf } = shape;
const isKept = record<Kept>({
  version: whole,
  nextNumber: count,
  terminals: listOf(record<KeptTerminal>({ number: count, name: text, agent: text, folder: text, conversation: orNull(text), running: yesOrNo })),
});

function parsed(written: string): Kept | null {
  try {
    const value: unknown = JSON.parse(written);
    return isKept(value) && value.version === VERSION ? value : null;
  } catch {
    return null;
  }
}

const written = ({ nextNumber, terminals }: Desk): string => {
  const kept: Kept = {
    version: VERSION,
    nextNumber,
    terminals: terminals.map(({ address, name, agent, folder, conversation, state }) => ({ number: address.number, name, agent, folder, conversation: conversation?.id ?? null, running: state.kind !== 'stopped' })),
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
    const found = existsSync(this._file) ? readFileSync(this._file, 'utf8') : null;
    const kept = found === null ? null : parsed(found);
    const putAside = found !== null && kept === null ? this._putAside(now) : null;
    const { nextNumber, terminals } = kept ?? { nextNumber: fresh ? 1 : Math.ceil(now / SECOND), terminals: [] };
    const at = (number: number): Address => ({ machine, number });
    return {
      desk: {
        machine: { id: machine, name: this._machineName },
        nextNumber,
        terminals: terminals.map(({ number, name, agent, folder, conversation }) => ({
          address: at(number), name, agent, folder, state: { kind: 'stopped', code: null, why: null }, since: now, conversation: conversation === null ? null : { id: conversation },
        })),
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

  private _putAside(now: number): string {
    const aside = path.join(path.dirname(this._file), `desk.unreadable-${now}.json`);
    renameSync(this._file, aside);
    return aside;
  }
}
