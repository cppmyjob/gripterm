import { DestroyRef, Injectable, type Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { type Address, keyOf, sameAddress, wayTo } from '@gripterm/core';
import type { Told, WorkFolder } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { Sizes } from '../settings/sizes';

/** An agent that works for long is looked after now and then. */
const WHILE_IT_WORKS_MS = 30_000;
const TICK_MS = 5000;

type Work = Told<'work'>;
interface Heard {
  readonly work: Work;
  /** By the clock of this page. */
  readonly at: number;
}

/**
 * Where the agent in front works, and on what.
 *
 * It is asked for only while somebody looks and there is a reason: another terminal, an
 * agent that does something else now, a person who comes back or has done something
 * themselves. How often git is started for that is up to the program.
 */
@Injectable()
export class FolderWork {
  /** Null until the program has answered. What was heard before stays until the new answer is there. */
  public readonly now = computed(() => this._heard().get(this._key())?.work ?? null);
  public readonly folders = computed<readonly WorkFolder[]>(() => this.now()?.folders ?? []);
  /** Those the agent works in, without what somebody only looks into. */
  public readonly places = computed(() => this.folders().filter(({ why }) => why !== 'opened'));
  /** Why there is nothing to show. */
  public readonly refused = signal<string | null>(null);
  /** Repositories in those folders that somebody looks into. */
  public readonly opened = signal<readonly string[]>([]);
  /** What time it is, as far as a list has to know it. */
  public readonly clock: Signal<number>;

  private readonly _desk = inject(Desk);
  private readonly _questions = inject(Questions);
  private readonly _sizes = inject(Sizes);
  private readonly _connection = inject(CONNECTION);
  private readonly _heard = signal<ReadonlyMap<string, Heard>>(new Map());
  private readonly _clock = signal(Date.now());
  private readonly _key = computed(() => { const terminal = this._desk.chosen(); return terminal === null ? '' : keyOf(terminal.address); });
  private readonly _doing = computed(() => `${this._key()} ${this._desk.chosen()?.state.kind}`);
  /** What there is to ask, while somebody waits for the last answer. */
  private readonly _wanted = { asks: false, anew: false, touched: new Set<string>() };
  private _asking = false;
  /** When all of it was asked for anew. What an agent names meanwhile is asked for too, and that is no look at everything. */
  private _anewAt = 0;
  private _later: ReturnType<typeof setTimeout> | undefined;
  private _commits = false;
  /** Who waits to hear of a file or folder. */
  private _waiting: readonly { readonly path: string; readonly resolve: () => void }[] = [];

  constructor() {
    this.clock = this._clock.asReadonly();
    effect(() => {
      // Another terminal, this one does something else now, or the program is there again.
      this._doing();
      if (this._sizes.areFilesOpen() && this._connection.open()) untracked(() => { this._want({ anew: true }); });
    });
    this._connection.onLetter((letter) => {
      const terminal = this._desk.chosen();
      if (letter.kind === 'stirred' && terminal !== null && sameAddress(letter.terminal, terminal.address)) this._want({});
    });
    const clock = setInterval(() => { this._tick(); }, TICK_MS);
    const cameBack = (): void => { this._want({ anew: true }); };
    globalThis.addEventListener('focus', cameBack);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(clock);
      clearTimeout(this._later);
      globalThis.removeEventListener('focus', cameBack);
    });
  }

  /** The person has done something with this file or folder and wants to see at once what came of it. */
  public touch(path: string): void {
    this._want({ touched: path });
  }

  /** The same, and it is over when the page has heard what came of it. */
  public async see(path: string): Promise<void> {
    await new Promise<void>((resolve) => {
      this._waiting = [...this._waiting, { path, resolve }];
      this.touch(path);
    });
  }

  /** Somebody looks at the commits, or does not any more. */
  public wantCommits(wanted: boolean): void {
    this._commits = wanted;
    if (wanted) this._want({ anew: true });
  }

  /** When something was that was so long ago when it was heard, by the clock of this page. */
  public since(agoMs: number): number {
    return (this._heard().get(this._key())?.at ?? this._clock()) - agoMs;
  }

  /** How long ago that is by now. */
  public ago(since: number): number {
    return Math.max(0, this._clock() - since);
  }

  /** The nearest folder this file lies in. */
  public folderOf(path: string): WorkFolder | null {
    return this.folders().filter((folder) => wayTo(folder.path, path) !== null).sort((one, other) => other.path.length - one.path.length)[0] ?? null;
  }

  private _want({ anew = false, touched }: { readonly anew?: boolean; readonly touched?: string }): void {
    this._wanted.asks = true;
    this._wanted.anew ||= anew;
    if (touched !== undefined) this._wanted.touched.add(touched);
    if (!this._asking) void this._ask();
  }

  /** One question after the other. What is wanted meanwhile goes into the next one. */
  private async _ask(): Promise<void> {
    this._asking = true;
    for (let terminal = this._next(); terminal !== null; terminal = this._next()) {
      const [touched = null] = this._wanted.touched;
      const { anew } = this._wanted;
      if (touched !== null) this._wanted.touched.delete(touched);
      this._wanted.asks = this._wanted.touched.size > 0;
      this._wanted.anew = false;
      if (anew) this._anewAt = Date.now();
      // Whoever begins to wait from now on waits for the next answer.
      const waiting = this._waiting.filter(({ path }) => path === touched);
      this._waiting = this._waiting.filter(({ path }) => path !== touched);
      const { told, refused } = await this._questions.ask({ kind: 'work', terminal, anew, touched, opened: this.opened(), ...this._commits ? { commits: true } : {} });
      this._hear(terminal, told, refused);
      for (const { resolve } of waiting) resolve();
    }
    this._asking = false;
  }

  /** Whose files are to be asked for now; null when nobody wants to know, or nobody looks. */
  private _next(): Address | null {
    return this._wanted.asks && this._sizes.areFilesOpen() ? this._desk.chosen()?.address ?? null : null;
  }

  private _hear(terminal: Address, work: Work | null, refused: string | null): void {
    clearTimeout(this._later);
    this._clock.set(Date.now());
    this.refused.set(refused);
    if (work === null) return;
    this._heard.update((before) => new Map(before).set(keyOf(terminal), { work, at: Date.now() }));
    if (work.again !== null) this._later = setTimeout(() => { this._want({}); }, work.again);
  }

  private _tick(): void {
    this._clock.set(Date.now());
    if (this._desk.chosen()?.state.kind === 'working' && Date.now() - this._anewAt >= WHILE_IT_WORKS_MS && document.visibilityState === 'visible') this._want({ anew: true });
  }
}
