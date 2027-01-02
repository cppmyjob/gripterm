import { Injectable, Injector, afterNextRender, inject } from '@angular/core';
import type { Address } from '@gripterm/core';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { asWords, bringsFiles, carried, carries } from '../files/carried';
import { asEnding } from '../files/lines';
import { Sheets } from '../files/sheets';
import { Attention } from '../look/attention';
import { Doing } from '../look/doing';
import { Notice } from '../look/notice';
import { Draft } from './draft';
import { Replies } from './replies';
import { howToCopyAPath } from '../look/this-system';

/** One in a letter takes a third more, and a letter has its limit. */
const LARGEST_PICTURE = 10_485_760;
const ONLY_PICTURES = 'Only a picture can be dropped here: the browser does not say where a file lies.';
const TOO_LARGE = 'Only a picture of up to 10 MB can be dropped here.';

/** Takes words, and tells why not. */
type Taker = (words: readonly string[]) => Promise<string | null> | string | null;

/** Why these are not taken; null when they are. */
function whyNot(files: readonly File[]): string | null {
  if (!files.every(({ type }) => type.startsWith('image/'))) return `${ONLY_PICTURES} ${howToCopyAPath()}`;
  return files.some(({ size }) => size > LARGEST_PICTURE) ? `${TOO_LARGE} ${howToCopyAPath()}` : null;
}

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
  private readonly _injector = inject(Injector);

  /** The path of a file, with the lines the person is in when the keyboard is there and the agent finds the same ones. */
  public asPlace(path: string): string {
    const lines = this._sheets.isOnTheDisk() ? this._attention.text?.lines() ?? null : null;
    return asWords(`${path}${lines === null ? '' : asEnding(lines)}`);
  }

  public over(event: DragEvent): void {
    if (carries(event) || bringsFiles(event)) event.preventDefault();
  }

  /** A file from one of the lists, or from another program. */
  public drop(event: DragEvent): void {
    if (carries(event)) void this.give(carried(event));
    else if (bringsFiles(event)) void this.bring([...event.dataTransfer?.files ?? []]);
  }

  /** The form for a new terminal comes. One for a piece of work goes before that, with all that was changed in it: the next words are not for that. */
  public begin(file: { readonly path: string; readonly words: string } | null = null): void {
    const begins = (): void => {
      if (file !== null) this._draft.handed.set(file);
      this._doing.begin('new');
    };
    if (this._draft.task() === null) { begins(); return; }
    this._doing.finish();
    afterNextRender({ read: begins }, { injector: this._injector });
  }

  /** With this file in the first words. */
  public toANewOne(path: string, words = asWords(path)): void {
    this.begin({ path, words });
  }

  /** Files of another program, let go over the terminal. An agent gets a copy of a picture. Of a text it would change the copy, and the person would look at the file. */
  public async bring(files: readonly File[]): Promise<void> {
    const why = whyNot(files);
    this._notice.words.set(why);
    if (why !== null) return;
    // The copies take a moment, and the person may be somewhere else by then. So the keyboard comes here now and not later.
    const take = this._whoeverIsHere();
    this._attention.toTheTerminal();
    const brought = this._copied(files, take);
    if (this._doing.creating()) this._draft.expect(brought);
    const refused = await brought;
    if (refused !== null) this._notice.words.set(refused);
  }

  public async give(path: string, words = asWords(path)): Promise<void> {
    if (this._doing.creating()) { this._draft.handed.set({ path, words }); return; }
    const refused = await this._whoeverIsHere()([words]);
    this._notice.words.set(refused);
    if (refused === null) this._attention.toTheTerminal();
  }

  private async _copied(files: readonly File[], take: Taker): Promise<string | null> {
    const answers = await Promise.all(files.map(async (file) => await this._questions.ask({ kind: 'copy', name: file.name, data: await dataOf(file) })));
    return answers.find((answer) => answer.refused !== null)?.refused ?? await take(answers.map(({ told }) => asWords(told?.path ?? '')));
  }

  /** What the person has before them now: the form for a new terminal, the line below a file, or the terminal in front. */
  private _whoeverIsHere(): Taker {
    const terminal = this._desk.chosen()?.address;
    if (terminal === undefined || this._doing.creating()) return (words) => { for (const one of words) this._draft.take({ path: '', words: one }); return null; };
    if (!this._sheets.wide()) return async (words) => await this._put(terminal, words);
    const beside = this._sheets.front()?.path ?? null;
    return (words) => this._replies.add(words.join(' '), { terminal, beside });
  }

  /** One after the other: an agent takes a path for a picture only when it comes alone. */
  private async _put(terminal: Address, words: readonly string[]): Promise<string | null> {
    for (const text of words) {
      const { refused } = await this._desk.ask({ kind: 'put', terminal, text, send: false });
      if (refused !== null) return refused;
    }
    return null;
  }
}
