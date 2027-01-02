import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import type { DoneView } from '@gripterm/protocol';
import { Questions } from '../connection/questions';
import { Board } from './board';

/** A piece of work that is done. */
export interface DoneOne extends DoneView {
  /** When the person has said so, by the clock of this page. */
  readonly at: number;
}

/** What is done in one workflow, for whoever has pressed the number of it. */
@Injectable()
export class DoneOnes {
  /** The workflow, and the button the list opens at; null when nobody looks at any. */
  public readonly asked = signal<{ readonly lane: string; readonly beside: DOMRect } | null>(null);
  /** The last one first. Null until the program has answered. */
  public readonly all = signal<readonly DoneOne[] | null>(null);
  /** There are some that were done before those. */
  public readonly isMore = signal(false);
  /** Why nobody can see them. */
  public readonly refused = signal<string | null>(null);

  private readonly _board = inject(Board);
  private readonly _questions = inject(Questions);

  constructor() {
    // While it is open one may come or go: the person has taken it out, or takes that back.
    effect(() => {
      const isThere = this._board.lanes().some(({ id }) => id === this.asked()?.lane);
      if (!this._board.isWanted() || !isThere) this.asked.set(null);
      else void untracked(async () => { await this._read(this.all()?.length ?? 0); });
    });
  }

  public ask(lane: string, button: Element): void {
    this.all.set(null);
    this.refused.set(null);
    this.asked.set({ lane, beside: button.getBoundingClientRect() });
  }

  /** What was done before those that stand there. */
  public async more(): Promise<void> {
    await this._read((this.all()?.length ?? 0) + 1);
  }

  /** So many at least, as far as there are any. */
  private async _read(wanted: number): Promise<void> {
    const asked = this.asked();
    let all: readonly DoneOne[] = [];
    let isMore = asked !== null;
    while (isMore && asked !== null) {
      const { refused, told } = await this._questions.ask({ kind: 'done', workflow: asked.lane, behind: all.at(-1)?.address.number ?? null });
      // They look at another one by now, or at none.
      if (this.asked() !== asked) return;
      this.refused.set(refused);
      if (told === null) return;
      all = [...all, ...told.done.map((one) => ({ ...one, at: Date.now() - one.agoMs }))];
      this.isMore.set(told.isMore);
      isMore = told.isMore && told.done.length > 0 && all.length < wanted;
    }
    this.all.set(all);
  }
}
