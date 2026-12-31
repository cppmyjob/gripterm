import { Injectable, inject, signal } from '@angular/core';
import type { Model } from '@gripterm/core';
import { Questions } from '../connection/questions';

/** Which models the agents offer, as far as they have said it. It stays as long as the page: the form comes and goes. */
@Injectable()
export class Models {
  private readonly _questions = inject(Questions);
  private readonly _known = signal<ReadonlyMap<string, readonly Model[]>>(new Map());

  /** Nothing as long as nobody has said it. */
  public of(agent: string | null): readonly Model[] {
    return this._known().get(agent ?? '') ?? [];
  }

  /** What it said before stays there until it answers, and also when it does not. */
  public async ask(agent: string): Promise<void> {
    const { told } = await this._questions.ask({ kind: 'models', agent });
    if (told !== null) this._known.update((all) => new Map([...all, [agent, told.models]]));
  }
}
