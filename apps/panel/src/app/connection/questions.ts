import { Injectable, effect, inject } from '@angular/core';
import type { Question, Subject, Told } from '@gripterm/protocol';
import { CONNECTION } from './connection';

/** The answer, or why there is none. */
export type Heard<Kind extends Subject = Subject> =
  | { readonly refused: null; readonly told: Told<Kind> }
  | { readonly refused: string; readonly told: null };

const NOBODY_THERE = { refused: 'Gripterm does not answer.', told: null } as const;

/** Asks the program about files. Each question hears its own answer, and none waits for ever. */
@Injectable()
export class Questions {
  private readonly _connection = inject(CONNECTION);
  private readonly _asked = new Map<string, (heard: Heard) => void>();

  constructor() {
    this._connection.onLetter((letter) => {
      if (letter.kind !== 'told') return;
      const { refused, told } = letter;
      this._asked.get(letter.id)?.(told === null ? { refused: refused ?? NOBODY_THERE.refused, told: null } : { refused: null, told });
      this._asked.delete(letter.id);
    });
    effect(() => {
      if (this._connection.open()) return;
      for (const hear of this._asked.values()) hear(NOBODY_THERE);
      this._asked.clear();
    });
  }

  public async ask<Kind extends Subject>(question: Question<Kind>): Promise<Heard<Kind>> {
    if (!this._connection.open()) return NOBODY_THERE;
    const id = crypto.randomUUID();
    return await new Promise((resolve) => {
      this._asked.set(id, resolve as (heard: Heard) => void);
      this._connection.send({ kind: 'question', id, question: question as Question });
    });
  }
}
