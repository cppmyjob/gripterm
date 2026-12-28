import { Injectable, computed, inject, signal } from '@angular/core';
import type { DIALS, Settings, Way } from '@gripterm/core';
import { CONNECTION } from '../connection/connection';

/** How big things are in this window. The program counts and remembers: the page asks for a step and draws what it is told. */
@Injectable()
export class Sizes {
  /** Null until the program has said it. */
  public readonly now = computed(() => this._now());

  private readonly _connection = inject(CONNECTION);
  private readonly _now = signal<Settings | null>(null);

  constructor() {
    this._connection.onLetter((letter) => { if (letter.kind === 'settings') this._now.set(letter.settings); });
  }

  public turn(setting: keyof typeof DIALS, way: Way): void {
    this._connection.send({ kind: 'turn', setting, way });
  }
}
