import path from 'node:path';
import { type Draft, isDraft } from '@gripterm/protocol';
import { ByFile } from './by-file';

/** What somebody has written into files and not saved. One goes when it is saved, or taken back. */
export class Drafts extends ByFile<Draft> {
  constructor(folder: string, complain: (words: string) => void) {
    super({ folder: path.join(folder, 'drafts'), isOne: isDraft, complain, words: { unread: 'What was written into a file and not saved', unwritten: 'What is written into a file and not saved' } });
  }
}
