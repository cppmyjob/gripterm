import { Injectable, inject } from '@angular/core';
import { Desk } from '../desk/desk';
import { Sheets } from '../files/sheets';
import { Attention } from '../look/attention';
import { Notice } from '../look/notice';
import { Replies } from './replies';

/** Puts the path of a file where the person writes to the agent. Nothing is sent: that is for them to do. */
@Injectable()
export class HandOver {
  private readonly _desk = inject(Desk);
  private readonly _sheets = inject(Sheets);
  private readonly _replies = inject(Replies);
  private readonly _attention = inject(Attention);
  private readonly _notice = inject(Notice);

  public async give(words: string): Promise<void> {
    const terminal = this._desk.chosen()?.address;
    if (this._sheets.wide()) this._replies.add(words);
    const { refused } = this._sheets.wide() || terminal === undefined ? { refused: null } : await this._desk.ask({ kind: 'put', terminal, text: words, send: false });
    this._notice.words.set(refused);
    if (refused === null) this._attention.toTheTerminal();
  }
}
