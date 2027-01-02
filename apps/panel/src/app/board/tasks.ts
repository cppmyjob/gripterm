import { Injectable, inject } from '@angular/core';
import { Questions } from '../connection/questions';
import { Doing } from '../look/doing';
import { Draft } from '../terminals/draft';
import { Board } from './board';
import type { Card } from './cards';
import { Moves } from './moves';

/** What the person has put on the board for later, and wants to see or to change now. */
@Injectable()
export class Tasks {
  private readonly _board = inject(Board);
  private readonly _doing = inject(Doing);
  private readonly _draft = inject(Draft);
  private readonly _moves = inject(Moves);
  private readonly _questions = inject(Questions);

  /** It comes into the usual form, as it was written. Its agent hears nothing of that. */
  public async open({ address, at }: Card): Promise<void> {
    const { refused, told } = await this._questions.ask({ kind: 'task', number: address.number });
    if (told === null) { this._moves.tell(refused, false); return; }
    this._draft.openTask(address, told, at === null ? null : { ...at, say: this._board.stageOf({ at })?.say ?? '' });
    this._doing.begin('new');
  }
}
