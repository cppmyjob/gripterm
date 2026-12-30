import { type Signal, computed, signal } from '@angular/core';
import type { Mode, Sheet } from './sheet';

/** A line somebody has named. The same line may be wanted again, and that is another wish. */
interface Goal {
  readonly line: number;
}

/** A file as it was once, and when that was. It stays like that, and nobody can change it. */
export interface Past {
  readonly words: string;
  readonly sheet: Sheet;
}

/** A file as a person looks at it. */
interface Look {
  readonly path: string;
  /** Null when it is the one that lies on the disk now. */
  readonly past: Past | null;
  readonly goal: Goal | null;
  /** Null while the person has not chosen one. */
  readonly mode: Mode | null;
}

/** The file a person looks at beside a terminal. */
interface Front extends Look {
  /** Tells this visit from every other one, also of the same file. */
  readonly visit: number;
  /** It lies over the terminal. */
  readonly wide: boolean;
  /** The one that was there before, as the person has left it. What was there before that one nobody remembers. */
  readonly before: Look | null;
}

const lookAt = ({ path, past, goal, mode }: Look): Look => ({ path, past, goal, mode });
const isTheSame = (one: Look, other: Look): boolean => one.path === other.path && one.past?.words === other.past?.words;

/** Which file stands beside each terminal. It is there again when the person comes back to that terminal. */
export class Fronts {
  /** The one beside the terminal in front. */
  public readonly now: Signal<Front | null>;
  /** Its path, when it is one that lies on the disk. */
  public readonly path: Signal<string | null>;
  private readonly _key: Signal<string>;
  private readonly _all = signal<ReadonlyMap<string, Front>>(new Map());
  private _visits = 0;

  constructor(key: Signal<string>) {
    this._key = key;
    this.now = computed(() => this._all().get(key()) ?? null);
    this.path = computed(() => { const front = this.now(); return front?.past === null ? front.path : null; });
  }

  /** The next one has the width of the one before. */
  public bring(next: Look): void {
    const last = this.now();
    const isAnother = last !== null && !isTheSame(last, next);
    this._visit({ ...next, wide: last?.wide ?? false, before: isAnother ? lookAt(last) : last?.before ?? null });
  }

  /** The one that was there before comes again, and then this one is the one before it. */
  public back(): void {
    const last = this.now();
    if (last !== null && last.before !== null) this._visit({ ...last.before, wide: last.wide, before: lookAt(last) });
  }

  public change(over: Partial<Pick<Front, 'goal' | 'mode' | 'wide'>>): void {
    const front = this.now();
    if (front !== null) this._put({ ...front, ...over });
  }

  public shut(): void {
    this._all.update((before) => new Map([...before].filter(([key]) => key !== this._key())));
  }

  /** What stood there without a terminal is not to come back when all are closed again. */
  public leave(key: string): void {
    this._all.update((before) => (before.has(key) ? new Map([...before].filter(([other]) => other !== key)) : before));
  }

  /** Somebody sees this file as it is now, beside one of the terminals. */
  public has(path: string): boolean {
    return [...this._all().values()].some((front) => front.past === null && front.path === path);
  }

  /** What was in a file once is known now. It may be behind another terminal by then, or gone. */
  public fill(past: Past, sheet: Sheet): void {
    this._each((look) => (look.past === past ? { ...look, past: { ...past, sheet } } : look));
  }

  /** Files have other names now. What a commit has left keeps the name it had. */
  public rename(now: (path: string) => string): void {
    this._each((look) => (look.past === null ? { ...look, path: now(look.path) } : look));
  }

  private _visit(front: Omit<Front, 'visit'>): void {
    this._visits += 1;
    this._put({ ...front, visit: this._visits });
  }

  private _put(front: Front): void {
    this._all.update((before) => new Map(before).set(this._key(), front));
  }

  private _each(how: (look: Look) => Look): void {
    this._all.update((all) => new Map([...all].map(([key, front]) => [key, { ...front, ...how(lookAt(front)), before: front.before === null ? null : how(front.before) }])));
  }
}
