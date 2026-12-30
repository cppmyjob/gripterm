import { Injectable, inject } from '@angular/core';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { asWords } from '../files/carried';
import { asEnding } from '../files/lines';
import { Sheets } from '../files/sheets';
import { Attention } from '../look/attention';
import { Doing } from '../look/doing';
import { Notice } from '../look/notice';
import { Draft } from './draft';
import { Replies } from './replies';

/** One in a letter takes a third more, and a letter has its limit. */
const LARGEST_PICTURE = 10_485_760;
const ONLY_PICTURES = 'Only a picture can be dropped here: the browser does not say where a file lies. In the Explorer Ctrl+Shift+C copies its path, and here Ctrl+V pastes it.';

/** What is in a file, in the letters of a letter; nothing when it cannot be read, and that is no picture. */
async function dataOf(file: File): Promise<string> {
  return await new Promise((resolve) => {
    const reader = new FileReader();
    reader.addEventListener('loadend', () => { resolve(typeof reader.result === 'string' ? reader.result.replace(/^[^,]*,/u, '') : ''); });
    reader.readAsDataURL(file);
  });
}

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
  private readonly _questions = inject(Questions);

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

  /** Files of another program, let go over the terminal. An agent gets a copy of a picture. Of a text it would change the copy, and the person would look at the file. */
  public async bring(files: readonly File[]): Promise<void> {
    if (!files.every(({ type, size }) => type.startsWith('image/') && size <= LARGEST_PICTURE)) { this._notice.words.set(ONLY_PICTURES); return; }
    const answers = await Promise.all(files.map(async (file) => await this._questions.ask({ kind: 'copy', name: file.name, data: await dataOf(file) })));
    const refused = answers.find((answer) => answer.refused !== null)?.refused;
    if (refused === undefined) await this.give(answers.map(({ told }) => asWords(told?.path ?? '')).join(' '));
    else this._notice.words.set(refused);
  }

  public async give(words: string): Promise<void> {
    const terminal = this._desk.chosen()?.address;
    if (this._sheets.wide()) this._replies.add(words);
    const { refused } = this._sheets.wide() || terminal === undefined ? { refused: null } : await this._desk.ask({ kind: 'put', terminal, text: words, send: false });
    this._notice.words.set(refused);
    if (refused === null) this._attention.toTheTerminal();
  }
}
