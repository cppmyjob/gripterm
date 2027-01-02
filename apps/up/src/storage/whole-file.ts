import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { shape } from '@gripterm/protocol';

/** Windows refuses while somebody has the file open, and that somebody is usually done in a moment. */
const TRIES = 4;
const FIRST_PAUSE_MS = 5;
const LONGER = 3;

const pause = (ms: number): void => { Atomics.wait(new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)), 0, 0, ms); };

export function patiently<Result>(does: () => Result): Result {
  for (let attempt = 1; attempt < TRIES; attempt += 1) {
    try {
      return does();
    } catch {
      pause(FIRST_PAUSE_MS * LONGER ** (attempt - 1));
    }
  }
  // The last failure is the one worth telling, in the words of the system.
  return does();
}

/** Writes a file whole or not at all: whoever reads it sees the old one or the new one. It waits, because it also has to work in the last moment of the program. With `atOnce` it is there even when the power fails a moment later. */
export function writeWhole(file: string, text: Buffer | string, { atOnce = false }: { readonly atOnce?: boolean } = {}): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const beside = `${file}.${process.pid}.new`;
  try {
    writeFileSync(beside, text, { flush: atOnce });
    patiently(() => { renameSync(beside, file); });
  } catch (error) {
    rmSync(beside, { force: true });
    throw error;
  }
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Under this name a file lies beside itself that nobody could read. */
export function unreadable(file: string, now: number): string {
  const { dir, name, ext } = path.parse(file);
  return path.join(dir, `${name}.unreadable-${now}${ext}`);
}

/** What a file keeps, or null when there is no such file. One that cannot be read is not lost: it is put aside under another name, and that name is told. */
export function readKept<Kept>(file: string, isKept: shape.Check<Kept>, now: number): { readonly kept: Kept | null; readonly putAside: string | null } {
  if (!existsSync(file)) return { kept: null, putAside: null };
  const kept = parsed(readFileSync(file, 'utf8'));
  if (isKept(kept)) return { kept, putAside: null };
  const putAside = unreadable(file, now);
  renameSync(file, putAside);
  return { kept: null, putAside };
}
