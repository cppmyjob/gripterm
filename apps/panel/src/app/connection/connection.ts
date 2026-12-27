import { InjectionToken, type Signal } from '@angular/core';
import type { PageLetter, ProgramLetter } from '@gripterm/protocol';

/**
 * The way to a program. The page knows nothing else about it: whether the program is
 * on this computer or behind a relay, it is the same letters.
 */
export interface Connection {
  /** The program can be heard. */
  readonly open: Signal<boolean>;
  /** Lost when there is nobody to hear it. Whoever connects again is told everything anew. */
  readonly send: (letter: PageLetter) => void;
  readonly onLetter: (listener: (letter: ProgramLetter) => void) => void;
}

export const CONNECTION = new InjectionToken<Connection>('the way to the program');
