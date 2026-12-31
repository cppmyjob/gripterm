import { createHash } from 'node:crypto';
import { closeSync, constants, mkdirSync, openSync, rmSync } from 'node:fs';
import path from 'node:path';

/** Somebody has the file for himself alone as long as he runs, however he ends. Node has no name for it (sys/fcntl.h, O_EXLOCK). */
const ALONE = 0x20;
/** The name of a meeting point may not be longer than this. */
const LONGEST = 100;
const NAME_LENGTH = 16;
/** Nobody else on this computer has to look at it. */
const FOR_ME_ALONE = 0o600;

/** Where two programs on one folder talk. It is only a file here, and stays there when its program has fallen. */
export function meetingPoint(folder: string): string {
  const inside = path.posix.join(folder, 'meet');
  return Buffer.byteLength(inside) <= LONGEST ? inside : `/tmp/gripterm-${createHash('sha256').update(folder).digest('hex').slice(0, NAME_LENGTH)}`;
}

/** Takes the folder for this program, and gives back how to leave it; null when another one has it. What that has left of its meeting point is thrown away. */
export function takePlace(folder: string): (() => void) | null {
  mkdirSync(folder, { recursive: true });
  let lock: number;
  try {
    lock = openSync(path.join(folder, 'lock'), constants.O_RDWR | constants.O_CREAT | constants.O_NONBLOCK | ALONE, FOR_ME_ALONE);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EAGAIN') return null;
    throw error;
  }
  rmSync(meetingPoint(folder), { force: true });
  let isOurs = true;
  // Closed twice it could be the file of somebody else by then.
  return () => { if (isOurs) closeSync(lock); isOurs = false; };
}
