import { Injectable, computed, inject, signal } from '@angular/core';
import type { EarlierView } from '@gripterm/protocol';
import { Questions } from '../connection/questions';

/** Which conversations an agent has had in a folder, as far as somebody has answered. */
@Injectable()
export class Earlier {
  public readonly all = computed(() => this._all());

  private readonly _questions = inject(Questions);
  private readonly _all = signal<readonly EarlierView[]>([]);
  /** Tells the last question from those before it. */
  private _asked = 0;

  /** The person has gone on to another folder or another agent, and what comes now is not about that. */
  public forget(): void {
    this._asked += 1;
    this._all.set([]);
  }

  public async ask(agent: string, folder: string): Promise<void> {
    const asked = this._asked;
    const { told } = await this._questions.ask({ kind: 'earlier', agent, folder });
    if (asked === this._asked) this._all.set(told?.conversations ?? []);
  }
}
