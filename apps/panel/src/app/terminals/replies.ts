import { Injectable, computed, inject, signal } from '@angular/core';
import { type Address, type Deed, type SentRemarks, keyOf } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { Remarks } from '../files/remarks/remarks';
import { Sheets } from '../files/sheets';
import type { Waiting } from './waits';

/** What somebody has begun to write to an agent beside a file that lies over its terminal. */
interface Reply {
  readonly words: string;
  /** It is on its way: the program looks whether it can be sent, and whether it has left. */
  readonly leaves: boolean;
  /** Why it was not sent. */
  readonly refused: string | null;
  /** What had to come first then for the words that waited. Left out when none did. */
  readonly first: Waiting['waitsFor'] | undefined;
  /** The file it was begun beside. */
  readonly beside: string | null;
}
const NOTHING: Reply = { words: '', leaves: false, refused: null, first: undefined, beside: null };
const STILL_WAITS = 'Your last words still wait. Take them back first.';

/** Each terminal has its own. The words stay until they are sent, whatever is in front meanwhile. */
@Injectable()
export class Replies {
  public readonly reply = computed(() => this._all().get(this._key()) ?? NOTHING);
  /** What the agent in front is still to hear from the person, sent from here or from its card; null when nothing of that waits. */
  public readonly waiting = computed(() => this._desk.chosen()?.toSend ?? null);
  /** Why they were not sent, or not taken back, as long as nothing has changed there; null when they were. */
  public readonly refused = computed(() => { const { refused, first } = this.reply(); return first === this.waiting()?.waitsFor ? refused : null; });
  /** The terminals with words that nobody has sent. */
  public readonly begun = computed(() => this._desk.terminals().filter(({ address }) => (this._all().get(keyOf(address))?.words ?? '') !== ''));

  private readonly _desk = inject(Desk);
  private readonly _sheets = inject(Sheets);
  private readonly _remarks = inject(Remarks);
  private readonly _all = signal<ReadonlyMap<string, Reply>>(new Map());
  private readonly _key = computed(() => { const terminal = this._desk.chosen(); return terminal === null ? '' : keyOf(terminal.address); });

  public write(words: string): void {
    this._become(this._key(), { ...NOTHING, words, beside: this._sheets.front()?.path ?? null });
  }

  /** The path of a file, after what is there for this terminal. The words before it may be on their way. Tells why not: where others wait nobody would see it. */
  public add(path: string, { terminal, beside }: { readonly terminal: Address; readonly beside: string | null }): string | null {
    if (this._desk.terminals().some(({ address, toSend }) => toSend !== undefined && keyOf(address) === keyOf(terminal))) return STILL_WAITS;
    const { words, leaves } = this._all().get(keyOf(terminal)) ?? NOTHING;
    this._become(keyOf(terminal), { ...NOTHING, words: words.trim() === '' ? path : `${words.trimEnd()} ${path}`, leaves, beside });
    return null;
  }

  /** At once, or as soon as the agent can hear it. What is noted in the file goes with it, in one message. */
  public async send(): Promise<void> {
    const [{ words }, terminal] = [this.reply(), this._desk.chosen()];
    const message = terminal === null ? null : this._remarks.asMessage(terminal, words.trim());
    if (terminal === null || (message === null && words.trim() === '')) return;
    const what = message === null ? { text: words.trim(), waits: 'file' as const } : { ...message, waits: 'remarks' as const };
    this._remarks.leaving.set(message?.remarks ?? null);
    // What was not sent stays, so that nobody has to write it again. So does what has come to it meanwhile.
    await this._want(terminal, { kind: 'put', terminal: terminal.address, send: true, ...what }, (now) => now.slice(words.trimEnd().length).trimStart());
    this._remarks.leaving.set(null);
  }

  /** What waits there goes, whatever has kept it back. */
  public async sendNow(): Promise<void> {
    const terminal = this._desk.chosen();
    if (terminal !== null) await this._want(terminal, { kind: 'send-words-now', terminal: terminal.address }, (now) => now);
  }

  /** It is not sent, and stands in the line to be changed. What was noted in a file is still there. */
  public async takeBack(): Promise<void> {
    const terminal = this._desk.chosen();
    const { words = '', remarks } = terminal?.toSend ?? {};
    if (terminal !== null) await this._want(terminal, { kind: 'take-words-back', terminal: terminal.address }, (now) => `${remarks?.words ?? words} ${now}`.trim());
  }

  /** The same, done on the board. There is no place for it there: it belongs to the notes of that file. */
  public giveBack(terminal: Address, { words, path }: SentRemarks): void {
    const key = keyOf(terminal);
    const now = this._all().get(key) ?? NOTHING;
    if (words !== '') this._become(key, { ...now, words: `${words} ${now.words}`.trim(), beside: path });
  }

  /** `after` makes of what stands in the line then what it is when the program has done it. */
  private async _want({ address, toSend }: TerminalView, deed: Deed, after: (now: string) => string): Promise<void> {
    const key = keyOf(address);
    const before = this._all().get(key) ?? NOTHING;
    if (before.leaves) return;
    this._become(key, { ...before, leaves: true, refused: null, first: toSend?.waitsFor });
    const { refused } = await this._desk.ask(deed);
    const now = this._all().get(key) ?? NOTHING;
    this._become(key, { ...now, words: refused === null ? after(now.words) : now.words, leaves: false, refused });
  }

  private _become(key: string, reply: Reply): void {
    this._all.update((before) => new Map(before).set(key, reply));
  }
}
