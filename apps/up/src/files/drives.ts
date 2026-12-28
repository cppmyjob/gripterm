import { stat } from 'node:fs/promises';

const LONGEST_MS = 1000;
/** One that was asleep may be awake the next time. */
const ASK_AGAIN_MS = 60_000;
const ON_A_DRIVE = /^([a-z]):[\\/]/iu;

const look = async (root: string): Promise<unknown> => await stat(root).catch(() => null);

/**
 * Which drives answer. One that belongs to a computer far away may take half a minute
 * to say that it is not there, and everybody who wants a file from the disk would wait
 * behind that question.
 */
export class Drives {
  private readonly _look: (root: string) => Promise<unknown>;
  private readonly _longestMs: number;
  private readonly _known = new Map<string, { readonly answers: Promise<boolean>; readonly at: number }>();

  constructor(lookAt = look, longestMs = LONGEST_MS) {
    this._look = lookAt;
    this._longestMs = longestMs;
  }

  public async answers(file: string): Promise<boolean> {
    const drive = ON_A_DRIVE.exec(file)?.[1]?.toUpperCase();
    if (drive === undefined) return true;
    const before = this._known.get(drive);
    const known = before !== undefined && Date.now() - before.at < ASK_AGAIN_MS ? before : { answers: this._ask(`${drive}:\\`), at: Date.now() };
    this._known.set(drive, known);
    return await known.answers;
  }

  private async _ask(root: string): Promise<boolean> {
    const late = new Promise<false>((resolve) => { setTimeout(() => { resolve(false); }, this._longestMs).unref(); });
    return await Promise.race([this._look(root).then(() => true), late]);
  }
}
