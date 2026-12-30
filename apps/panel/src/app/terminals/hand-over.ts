import { Injectable, inject } from '@angular/core';
import { Desk } from '../desk/desk';
import { asWords } from '../files/carried';
import { asEnding } from '../files/lines';
import { Sheets } from '../files/sheets';
import { Attention } from '../look/attention';
import { Doing } from '../look/doing';
import { Notice } from '../look/notice';
import { Draft } from './draft';
import { Replies } from './replies';

/** Puts the path of a file where the person writes to the agent, or to a new one. Nothing is sent: that is for them to do. */
@Injectable()
export class HandOver {
  private readonly _desk = inject(Desk);
  private readonly _sheets = inject(Sheets);
  private readonly _replies = inject(Replies);
  private readonly _attention = inject(Attention);
  private readonly _notice = inject(Notice);
  private readonly _doing = inject(Doing);
  private readonly _draft = inject(Draft);

  /** The path of a file, with the lines the person is in when the keyboard is there and the agent finds the same ones. */
  public asPlace(path: string): string {
    const lines = this._sheets.isOnTheDisk() ? this._attention.text?.lines() ?? null : null;
    return asWords(`${path}${lines === null ? '' : asEnding(lines)}`);
  }

  /** The form for a new terminal comes, with this file in the first words. */
  public toANewOne(path: string, words = asWords(path)): void {
    this._draft.handed.set({ path, words });
    this._doing.begin('new');
  }

  public async give(words: string): Promise<void> {
    const terminal = this._desk.chosen()?.address;
    if (this._sheets.wide()) this._replies.add(words);
    const { refused } = this._sheets.wide() || terminal === undefined ? { refused: null } : await this._desk.ask({ kind: 'put', terminal, text: words, send: false });
    this._notice.words.set(refused);
    if (refused === null) this._attention.toTheTerminal();
  }
}
