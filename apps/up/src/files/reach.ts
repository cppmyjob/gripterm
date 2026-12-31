import type { NotNow } from '@gripterm/core';
import { here } from '../system/here';
import { Drives } from './drives';

const NOT_THERE: NotNow = { refused: 'Gripterm does not look there.' };

/** What this program looks at on the disk, and what it leaves alone whoever asks for it. */
export class Reach {
  /** Every folder the person has chosen for a terminal. */
  public readonly chosen: () => readonly string[];
  private readonly _drives: Drives;

  constructor(chosen: () => readonly string[], drives = new Drives()) {
    this.chosen = chosen;
    this._drives = drives;
  }

  public async allows(file: string): Promise<boolean> {
    return here.mayLookAt(file, this.chosen()) && await this._drives.answers(file);
  }

  /** The answer about this file, or a refusal before anybody has looked at it. */
  public async to<Answer>(file: string, look: () => Promise<Answer>): Promise<Answer | NotNow> {
    return await this.allows(file) ? await look() : NOT_THERE;
  }
}
