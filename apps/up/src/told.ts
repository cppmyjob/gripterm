import type { ProgramLetter } from '@gripterm/protocol';
import type { Journal } from './journal';

/** Where the parts of the program say something: to the person, into the log, and to the pages. */
export interface Told {
  readonly journal: Journal;
  readonly complain: (words: string) => void;
  /** To every page that is open. */
  readonly tell: (letter: ProgramLetter) => void;
}
