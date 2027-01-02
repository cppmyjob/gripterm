import type { ProgramLetter } from '@gripterm/protocol';
import type { Journal } from './journal';

/** Where the parts of the program say something: to the person, into the log, and to the pages. */
export interface Told {
  readonly journal: Journal;
  readonly complain: (words: string) => void;
  /** To every page that is open. */
  readonly tell: (letter: ProgramLetter) => void;
}

interface Around extends Pick<Told, 'tell'> {
  readonly journal: Pick<Journal, 'write'>;
  /** In the console, when there is one. */
  readonly say: (line: string) => void;
  /** A page is open. */
  readonly isSomebodyThere: () => boolean;
}

/** The same may be found out again and again, and nobody wants to read it each time. */
const SAYS_AGAIN_AFTER_MS = 600_000;

/**
 * What the person has to hear, for nobody else can do anything about it. A program that was
 * started from the desktop has no console, so it is said in the window too, and much of it is
 * found out before there is one: then the first page that comes hears it.
 */
export class Troubles {
  private readonly _around: Around;
  private readonly _unheard = new Set<string>();
  private readonly _saidAt = new Map<string, number>();

  constructor(around: Around) {
    this._around = around;
  }

  public tell(words: string): void {
    const { say, journal, tell, isSomebodyThere } = this._around;
    say(words);
    journal.write(words);
    if (!isSomebodyThere()) { this._unheard.add(words); return; }
    if (Date.now() - (this._saidAt.get(words) ?? -Infinity) < SAYS_AGAIN_AFTER_MS) return;
    this._saidAt.set(words, Date.now());
    tell({ kind: 'trouble', words });
  }

  /** For a page that has just come. */
  public unheard(): readonly ProgramLetter[] {
    const all = [...this._unheard];
    this._unheard.clear();
    return all.length === 0 ? [] : [{ kind: 'trouble', words: all.join('\n') }];
  }
}
