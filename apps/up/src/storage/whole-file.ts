import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Windows refuses while somebody reads the file, and that somebody is usually done in a moment. */
const TRIES = 4;
const FIRST_PAUSE_MS = 5;
const LONGER = 3;

const pause = (ms: number): void => { Atomics.wait(new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)), 0, 0, ms); };

function putInPlace(from: string, to: string): void {
  for (let attempt = 1; attempt < TRIES; attempt += 1) {
    try {
      renameSync(from, to);
      return;
    } catch {
      pause(FIRST_PAUSE_MS * LONGER ** (attempt - 1));
    }
  }
  // The last failure is the one worth telling, in the words of the system.
  renameSync(from, to);
}

/** Writes a file whole or not at all: whoever reads it sees the old one or the new one. It waits, because it also has to work in the last moment of the program. */
export function writeWhole(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const beside = `${file}.${process.pid}.new`;
  try {
    writeFileSync(beside, text);
    putInPlace(beside, file);
  } catch (error) {
    rmSync(beside, { force: true });
    throw error;
  }
}
