import { Injectable, computed, inject, signal } from '@angular/core';
import { samePath } from '@gripterm/core';
import type { Errand, Question, WorkFolder } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Questions } from '../connection/questions';
import { FolderWork } from '../files/work';

export const NAMES: Readonly<Record<Errand['what'], string>> = { check: 'Check', pull: 'Pull', push: 'Push' };
export const isUnderWay = ({ state }: Errand): boolean => state === 'runs' || state === 'waits';

/** What is under way with the servers of the repositories. The program keeps it, so it is there again when this page is loaded anew. */
@Injectable()
export class Errands {
  public readonly all = signal<readonly Errand[]>([]);
  /** For the button that opens the files: what is under way, and whether it waits for somebody. */
  public readonly words = computed(() => {
    const waits = this.all().find(({ state }) => state === 'asks' || state === 'waits');
    const runs = waits ?? this.all().find(isUnderWay);
    return runs === undefined ? null : `${NAMES[runs.what]}${waits === undefined ? '…' : ' waits'}`;
  });
  /** One more whenever something is to be seen that the person has done, wherever their mouse is. */
  public readonly ends = signal(0);
  /** Why nothing has begun, by the folder. */
  public readonly refused = signal<ReadonlyMap<string, string>>(new Map());

  private readonly _questions = inject(Questions);
  private readonly _work = inject(FolderWork);

  constructor() {
    inject(CONNECTION).onLetter((letter) => { if (letter.kind === 'errands') this._hear(letter.errands); });
  }

  /** Two terminals may write the same folder in other letters. */
  public of(folder: string): Errand | null {
    return this.all().find((errand) => samePath(errand.folder, folder)) ?? null;
  }

  /** Begins it with what the person sees now: they have pressed a button that says so. */
  public async begin({ path: folder, head, history }: WorkFolder, what: Errand['what']): Promise<void> {
    const { branch, push, pull } = history ?? { branch: null, push: null, pull: null };
    const sides = { check: [pull, push], pull: [pull], push: [push] }[what];
    const servers = [...new Set(sides.flatMap((side) => side?.server ?? []))].filter((server) => history?.servers.includes(server) === true);
    // A push finds the server where the list has shown it, or sends nothing.
    const theirs = what !== 'push' || push === null ? null : push.isThere === false ? '' : push.head ?? null;
    if (branch !== null) await this._ask(folder, { kind: 'errand', folder, what, branch, head, servers, theirs });
  }

  /** The person is sure about what it has asked them. */
  public async goOn(folder: string): Promise<void> {
    await this._ask(folder, { kind: 'sure', folder });
  }

  /** Stops it, or takes away how it has ended. */
  public async cancel(folder: string): Promise<void> {
    await this._ask(folder, { kind: 'cancel', folder });
  }

  /** From now on it goes to this server, or comes from there. */
  public async choose({ path: folder, history }: WorkFolder, way: 'pull' | 'push', server: string): Promise<void> {
    await this._ask(folder, { kind: 'server', folder, branch: history?.branch ?? '', way, server });
    await this._show(folder);
  }

  /** Shows more of it in a program of the person. */
  public async openTool(folder: string): Promise<void> {
    await this._ask(folder, { kind: 'tool', folder });
  }

  private async _ask(folder: string, question: Question<'cancel' | 'errand' | 'server' | 'sure' | 'tool'>): Promise<void> {
    this.refused.set(new Map());
    const { refused } = await this._questions.ask(question);
    if (refused !== null) this.refused.set(new Map([[folder, refused]]));
  }

  private _hear(errands: readonly Errand[]): void {
    const running = new Set(this.all().filter(isUnderWay).map(({ folder }) => folder));
    this.all.set(errands);
    for (const errand of errands) if (running.has(errand.folder) && !isUnderWay(errand)) void this._show(errand.folder);
  }

  private async _show(folder: string): Promise<void> {
    await this._work.see(folder);
    this.ends.update((count) => count + 1);
  }
}
