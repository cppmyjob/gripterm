import { Injectable, computed, inject, signal } from '@angular/core';
import { type Address, keyOf } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { Sheets } from '../files/sheets';

/** What somebody has begun to write to an agent beside a file that lies over its terminal. */
interface Reply {
  readonly words: string;
  /** It is on its way: the program looks whether it can be sent, and whether it has left. */
  readonly leaves: boolean;
  /** Why it was not sent. */
  readonly refused: string | null;
  /** The file it was begun beside. */
  readonly beside: string | null;
}
const NOTHING: Reply = { words: '', leaves: false, refused: null, beside: null };

/** Each terminal has its own. The words stay until they are sent, whatever is in front meanwhile. */
@Injectable()
export class Replies {
  public readonly reply = computed(() => this._all().get(this._key()) ?? NOTHING);
  /** The terminals with words that nobody has sent. */
  public readonly begun = computed(() => this._desk.terminals().filter(({ address }) => (this._all().get(keyOf(address))?.words ?? '') !== ''));

  private readonly _desk = inject(Desk);
  private readonly _sheets = inject(Sheets);
  private readonly _all = signal<ReadonlyMap<string, Reply>>(new Map());
  private readonly _key = computed(() => { const terminal = this._desk.chosen(); return terminal === null ? '' : keyOf(terminal.address); });

  public write(words: string): void {
    this._become(this._key(), { ...NOTHING, words, beside: this._sheets.front()?.path ?? null });
  }

  /** The path of a file, after what is there for this terminal. The words before it may be on their way. */
  public add(path: string, { terminal, beside }: { readonly terminal: Address; readonly beside: string | null }): void {
    const { words, leaves } = this._all().get(keyOf(terminal)) ?? NOTHING;
    this._become(keyOf(terminal), { ...NOTHING, words: words.trim() === '' ? path : `${words.trimEnd()} ${path}`, leaves, beside });
  }

  public async send(): Promise<void> {
    const [terminal, key, { words, leaves }] = [this._desk.chosen(), this._key(), this.reply()];
    if (terminal === null || leaves || words.trim() === '') return;
    this._become(key, { ...this.reply(), leaves: true, refused: null });
    const { refused } = await this._desk.ask({ kind: 'put', terminal: terminal.address, text: words.trim(), send: true });
    // What was not sent stays, so that nobody has to write it again. So does what has come to it meanwhile.
    const now = this._all().get(key) ?? NOTHING;
    this._become(key, { ...now, words: refused === null ? now.words.slice(words.trimEnd().length).trimStart() : now.words, leaves: false, refused });
  }

  private _become(key: string, reply: Reply): void {
    this._all.update((before) => new Map(before).set(key, reply));
  }
}
