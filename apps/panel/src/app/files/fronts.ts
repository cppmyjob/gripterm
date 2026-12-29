import { type Signal, computed, signal } from '@angular/core';
import type { Mode, Sheet } from './sheet';

/** A line somebody has named, and which wish that was: the same line may be wanted again. */
interface Goal {
  readonly line: number;
  readonly wish: number;
}

/** A file as it was once, and when that was. It stays like that, and nobody can change it. */
export interface Past {
  readonly words: string;
  readonly sheet: Sheet;
}

/** The file a person looks at beside a terminal. */
interface Front {
  readonly path: string;
  /** Null when it is the one that lies on the disk now. */
  readonly past: Past | null;
  readonly goal: Goal | null;
  /** Null while the person has not chosen one. */
  readonly mode: Mode | null;
  /** It lies over the terminal. */
  readonly wide: boolean;
}

/** Which file stands beside each terminal. It is there again when the person comes back to that terminal. */
export class Fronts {
  /** The one beside the terminal in front. */
  public readonly now: Signal<Front | null>;
  /** Its path, when it is one that lies on the disk. */
  public readonly path: Signal<string | null>;
  private readonly _key: Signal<string>;
  private readonly _all = signal<ReadonlyMap<string, Front>>(new Map());

  constructor(key: Signal<string>) {
    this._key = key;
    this.now = computed(() => this._all().get(key()) ?? null);
    this.path = computed(() => { const front = this.now(); return front?.past === null ? front.path : null; });
  }

  /** The next one has the width of the one before. */
  public bring(front: Pick<Front, 'goal' | 'past' | 'path'>): void {
    this._all.update((before) => new Map(before).set(this._key(), { ...front, mode: null, wide: before.get(this._key())?.wide ?? false }));
  }

  public change(over: Partial<Pick<Front, 'goal' | 'mode' | 'wide'>>): void {
    const front = this.now();
    if (front !== null) this._all.update((before) => new Map(before).set(this._key(), { ...front, ...over }));
  }

  public shut(): void {
    this._all.update((before) => new Map([...before].filter(([key]) => key !== this._key())));
  }

  /** Somebody sees this file as it is now, beside one of the terminals. */
  public has(path: string): boolean {
    return [...this._all().values()].some((front) => front.past === null && front.path === path);
  }

  /** What was in a file once is known now. It may be behind another terminal by then, or gone. */
  public fill(past: Past, sheet: Sheet): void {
    this._all.update((before) => new Map([...before].map(([key, front]) => [key, front.past === past ? { ...front, past: { ...past, sheet } } : front])));
  }

  /** Files have other names now. What a commit has left keeps the name it had. */
  public rename(now: (path: string) => string): void {
    this._all.update((before) => new Map([...before].map(([key, front]) => [key, front.past === null ? { ...front, path: now(front.path) } : front])));
  }
}
