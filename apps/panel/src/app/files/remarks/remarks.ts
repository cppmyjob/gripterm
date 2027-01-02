import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { type Lying, MOST_REMARKS, type Remark, type SentRemarks, findRemarks, remarksInWords, samePath, wayTo } from '@gripterm/core';
import type { RemarkedFile, TerminalView } from '@gripterm/protocol';
import { CONNECTION } from '../../connection/connection';
import { Questions } from '../../connection/questions';
import { Desk } from '../../desk/desk';
import { Attention } from '../../look/attention';
import { Notice } from '../../look/notice';
import { textOf } from '../sheet';
import { Sheets } from '../sheets';
import { FolderWork } from '../work';
import type { Marked, OnTheScreen } from './words-in';

/** A remark with the number it has in this text, and where it lies there; null when somebody has changed that place. */
export interface Placed {
  readonly remark: Remark;
  readonly lies: Lying | null;
  readonly number: number;
}

/** A box beside a place of the text: for what the person wants to write about it, or with what they have written. */
export interface Opened {
  readonly path: string;
  readonly beside: DOMRect;
  /** Null for one that is there already. */
  readonly marked: Marked | null;
  /** And null for one that is not there yet. */
  readonly id: number | null;
}

const many = (count: number): string => (count === 1 ? '1 note' : `${count} notes`);

/** What the person has noted about places in their files. It waits until they send all of it about one file to the agent at once. */
@Injectable()
export class Remarks {
  public readonly opened = signal<Opened | null>(null);
  /** Words stand in the box that are written down nowhere yet. */
  public readonly isBegun = signal(false);
  /** A message with these goes into the line of an agent just now, and was not there before. */
  public readonly leaving = signal<SentRemarks | null>(null);
  /** The file in front, when something can be noted about it. An earlier text of it nobody changes any more. */
  public readonly path = computed(() => {
    const sheet = this._sheets.sheet();
    return sheet === null || this._sheets.past() !== null || sheet.picture !== null ? null : sheet.path;
  });
  /** Those about it, from the top. */
  public readonly here = computed<readonly Placed[]>(() => {
    const sheet = this._sheets.sheet();
    const all = sheet === null || this.path() === null ? [] : this._of(sheet.path);
    if (sheet === null || all.length === 0) return [];
    const places = findRemarks(all, textOf(sheet));
    const placed = all.map((remark, at) => ({ remark, lies: places[at] ?? null }));
    return placed.toSorted((one, other) => (one.lies ?? one.remark).from - (other.lies ?? other.remark).from).map((one, at) => ({ ...one, number: at + 1 }));
  });
  /** Those of them that stand in a message which its agent has not heard yet. Nobody changes them meanwhile. */
  public readonly onTheirWay = computed<ReadonlySet<number>>(() => this._onTheirWay(this.path() ?? ''));
  /** The others. They go with the next message. */
  public readonly toSend = computed(() => this.here().filter(({ remark }) => !this.onTheirWay().has(remark.id)));
  /** How many there are, and what becomes of them; null when there are none. */
  public readonly says = computed(() => {
    const [left, all] = [this.toSend().length, this.here().length];
    if (all === 0) return null;
    return left === 0 ? `${many(all)}, on the way to the agent` : `${many(left)}, not sent yet`;
  });
  /** What sends them. */
  public readonly sends = computed(() => (this.toSend().length === 0 ? null : `Send ${many(this.toSend().length)}`));
  /** The files with some that are not sent. */
  public readonly unsent = computed(() => this._all().filter(({ path, remarks }) => { const gone = this._onTheirWay(path); return remarks.some(({ id }) => !gone.has(id)); }).map(({ path }) => path));
  /** In any file. */
  public readonly isAny = computed(() => this._all().length > 0);

  private readonly _desk = inject(Desk);
  private readonly _sheets = inject(Sheets);
  private readonly _work = inject(FolderWork);
  private readonly _attention = inject(Attention);
  private readonly _notice = inject(Notice);
  private readonly _questions = inject(Questions);
  private readonly _document = inject(DOCUMENT);
  private readonly _all = signal<readonly RemarkedFile[]>([]);

  constructor() {
    inject(CONNECTION).onLetter((letter) => { if (letter.kind === 'remarks') this._all.set(letter.files); });
  }

  /** The keyboard is in a file about which something can be noted. */
  public isThere(): boolean {
    return this.path() !== null && this._attention.isInTheFile();
  }

  /** What the person has marked there. */
  public marked(): OnTheScreen | null {
    return this.isThere() ? this._attention.text?.marked() ?? null : null;
  }

  /** They want to write something about that. When nothing is marked they mean what they have written about the place where they are. */
  public begin(): void {
    const [place, there] = [this.marked(), this._there()];
    if (place === null && there !== null) { this.look(there.id, there.beside); return; }
    const why = this.here().length >= MOST_REMARKS ? `You have noted ${MOST_REMARKS} places in this file. Send them first.` : 'Mark the place in the file first. Then you can note something about it.';
    if (place === null || this.here().length >= MOST_REMARKS) this._notice.words.set(why);
    else this._open({ ...place, id: null });
  }

  /** They want to see what they have written there. */
  public look(id: number, beside: DOMRect): void {
    this._open({ beside, marked: null, id });
  }

  /** What is written in this box. Without any words there is nothing to say about that place. */
  public write({ path, id, marked }: Opened, words: string): void {
    const all = this._of(path);
    if (words.trim() === '') this._become(path, all.filter((one) => one.id !== id));
    else if (marked === null) this._become(path, all.map((one) => (one.id === id ? { ...one, words: words.trim() } : one)));
    // No two ever have the same number, or a new one could be taken for one that has gone.
    else {
      this._become(path, [...all, { id: Math.max(Date.now(), ...all.map((one) => one.id + 1)), ...marked, words: words.trim() }]);
      // It has its number and its line now. The next key would be written over what is marked.
      this._attention.text?.unmark();
    }
  }

  /** A file has another name now, or a folder it lies in. What is noted in it goes along. */
  public move(from: string, to: string): void {
    for (const { path, remarks } of this._all()) {
      if (wayTo(from, path) === null) continue;
      this._become(path, []);
      this._become(`${to}${path.slice(from.length)}`, remarks);
    }
  }

  /** Nobody is to hear those about the file in front any more. */
  public drop(): void {
    const [path, toSend] = [this.path(), new Set(this.toSend().map(({ remark }) => remark))];
    if (path !== null) this._become(path, this._of(path).filter((one) => !toSend.has(one)));
  }

  /** All that are not sent, in one message for this agent. In front stands what the person says about the whole of it. It reads the file on the disk, so the lines are counted there. */
  public asMessage({ folder }: TerminalView, words: string): { readonly text: string; readonly remarks: SentRemarks } | null {
    const [sheet, all] = [this._sheets.sheet(), this.toSend().map(({ remark }) => remark)];
    if (sheet === null || all.length === 0) return null;
    const { path, file, theirs } = sheet;
    const text = (theirs?.file ?? file)?.text ?? textOf(sheet);
    // An agent that works in several folders would look for a short path in the wrong one.
    const named = this._work.folders().length > 1 ? path : wayTo(folder, path) ?? path;
    return { text: remarksInWords(named, all, { text, words }), remarks: { path, ids: all.map(({ id }) => id), words } };
  }

  /** What is noted about the line the keyboard is in, and where its number stands; null when that is nothing, or when several lines are marked. */
  private _there(): { readonly id: number; readonly beside: DOMRect } | null {
    const [line, last] = this._attention.text?.lines() ?? [0, 0];
    const one = this.here().find(({ lies, remark }) => (lies ?? remark).from <= line && (lies ?? remark).to >= line);
    if (one === undefined || line !== last) return null;
    const { id } = one.remark;
    const beside = this._document.querySelector(`g-files [data-remark="${id}"]`) ?? this._document.activeElement;
    return { id, beside: beside?.getBoundingClientRect() ?? new DOMRect() };
  }

  private _onTheirWay(file: string): ReadonlySet<number> {
    const sent = [this.leaving(), ...this._desk.terminals().map(({ toSend }) => toSend?.remarks)];
    return new Set(sent.flatMap((one) => (one !== null && one !== undefined && samePath(one.path, file) ? one.ids : [])));
  }

  private _open(opened: Omit<Opened, 'path'>): void {
    const path = this.path();
    if (path !== null) this.opened.set({ path, ...opened });
  }

  private _of(path: string): readonly Remark[] {
    return this._all().find((one) => samePath(one.path, path))?.remarks ?? [];
  }

  /** It is so at once, and the program writes it down. */
  private _become(path: string, remarks: readonly Remark[]): void {
    this._all.update((all) => [...all.filter((one) => !samePath(one.path, path)), ...(remarks.length === 0 ? [] : [{ path, remarks }])]);
    void this._questions.ask({ kind: 'remark', path, remarks }).then(({ refused }) => { if (refused !== null) this._notice.words.set(refused); });
  }
}
