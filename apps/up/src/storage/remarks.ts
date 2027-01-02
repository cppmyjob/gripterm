import path from 'node:path';
import type { SentRemarks } from '@gripterm/core';
import { type RemarkedFile, isRemarkedFile } from '@gripterm/protocol';
import { ByFile } from './by-file';

/** What the person has written about places in their files, until an agent has it. */
export class Remarks extends ByFile<RemarkedFile> {
  /** An agent has these. The page may not have heard so yet, and brings them once more with the next one. */
  private readonly _gone = new Set<number>();

  constructor(folder: string, complain: (words: string) => void) {
    super({ folder: path.join(folder, 'remarks'), isOne: isRemarkedFile, complain, words: { unread: 'The notes about a file', unwritten: 'What you have noted about a file' } });
  }

  /** From now on it is these. */
  public become({ path: file, remarks }: RemarkedFile): void {
    const left = remarks.filter(({ id }) => !this._gone.has(id));
    if (left.length === 0) this.forget(file);
    else this.keep({ path: file, remarks: left });
  }

  /** They have left the line of an agent. Others about the same file may have come since, and it may have another name by now. */
  public drop({ ids }: SentRemarks): void {
    for (const id of ids) this._gone.add(id);
    for (const one of this.all) if (one.remarks.some(({ id }) => ids.includes(id))) this.become(one);
  }
}
