import { Injectable, computed, signal } from '@angular/core';
import { type Left, type Workflow, type WorkflowChange, asFile, edited, isSameName, likelyLetters, readWorkflow } from '@gripterm/core';

/** Nobody writes so many words about a list of stages. */
const LARGEST = 300_000;
const TOO_LARGE = 'This file is too large for a list of stages.';
const NO_TEXT = 'Nobody can read this as a text.';
/** For one that nobody has given a name. */
const NAMELESS = 'My workflow';

/** What is in the text, without what the person leaves out. */
export interface Taken {
  readonly workflow: Workflow;
  /** From which line each stage is. */
  readonly lines: readonly number[];
  /** So many stages and people the person has left out. */
  readonly out: number;
  /** What nobody could take, and why. */
  readonly left: readonly Left[];
  readonly by: string;
}

const NOTHING_OUT: { readonly stages: readonly string[]; readonly people: readonly string[] } = { stages: [], people: [] };
/** With these two bytes a file says itself in which letters it is written. */
const MARKS: Readonly<Partial<Record<string, string>>> = { fffe: 'utf-16le', feff: 'utf-16be' };
const HEX = 16;

/** In the letters of today, or in those the file says it has, or in the likely ones of an old program. Null for what is no text, a picture for example: no text has a zero in it. */
function textOf(bytes: ArrayBuffer, locale: string): string | null {
  const all = new Uint8Array(bytes);
  const mark = MARKS[[...all.slice(0, 2)].map((byte) => byte.toString(HEX)).join('')];
  if (mark === undefined && all.includes(0)) return null;
  try {
    return new TextDecoder(mark ?? 'utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(likelyLetters(locale)).decode(bytes);
  }
}

/** A workflow that somebody brings to the board: they write its stages, or give a text or a file that has them. It is here also while they look at a terminal in between. */
@Injectable()
export class Bringing {
  /** The place for it is open. */
  public readonly isWanted = signal(false);
  public readonly text = signal('');
  /** What the person calls it; null as long as the text says that. */
  public readonly named = signal<string | null>(null);
  /** Why a file was not taken. */
  public readonly trouble = signal<string | null>(null);

  /** Null as long as there is no text. */
  public readonly read = computed(() => { const text = this.text(); return text.trim() === '' ? null : readWorkflow(text, this._called()); });
  public readonly taken = computed((): Taken | null => {
    const read = this.read();
    if (read === null || 'wrong' in read) return null;
    const { workflow: all, lines, left, by } = read;
    const { stages, people } = this._out();
    const changes: readonly WorkflowChange[] = [
      ...all.stages.filter(({ name }) => stages.some((one) => isSameName(one, name))).map(({ id }) => ({ what: 'drop-stage', stage: id, to: null } as const)),
      ...all.people.filter((who) => people.some((one) => isSameName(one, who))).map((who) => ({ what: 'drop-person', who } as const)),
    ];
    // The last stage stays: there is no workflow without one.
    const workflow = changes.reduce((now, change) => { const next = edited(now, change); return 'refused' in next ? now : next.workflow; }, all);
    return { workflow, by, left, out: all.stages.length - workflow.stages.length + all.people.length - workflow.people.length, lines: workflow.stages.map(({ id }) => lines[all.stages.findIndex((one) => one.id === id)] ?? 0) };
  });
  public readonly name = computed(() => this.named() ?? this.taken()?.workflow.name ?? '');
  /** The file it would become now, and how it is called there. */
  public readonly file = computed(() => {
    const workflow = this.taken()?.workflow;
    if (workflow === undefined) return null;
    const name = this.name().trim() || workflow.name;
    return { name, text: asFile({ ...workflow, name }) };
  });

  private readonly _called = signal(NAMELESS);
  private readonly _out = signal(NOTHING_OUT);

  /** What they have left out stays out while they write on. */
  public write(text: string): void {
    this.trouble.set(null);
    this.text.set(text);
  }

  /** Another text, and nothing of what was said about the one before. */
  public give(text: string, called = NAMELESS): void {
    this.write(text);
    this._called.set(called);
    this._out.set(NOTHING_OUT);
    this.named.set(null);
  }

  public async open(file: File): Promise<void> {
    this.isWanted.set(true);
    const text = file.size > LARGEST ? null : await file.arrayBuffer().then((bytes) => textOf(bytes, navigator.language), () => null);
    // What they have written so far is still there when nobody can read the file.
    if (text === null) this.trouble.set(file.size > LARGEST ? TOO_LARGE : NO_TEXT);
    else this.give(text, file.name.replace(/\.[^.]+$/u, '') || NAMELESS);
  }

  public leaveOut(what: 'people' | 'stages', name: string): void {
    this._out.update((out) => ({ ...out, [what]: [...out[what], name] }));
  }

  public takeAll(): void {
    this._out.set(NOTHING_OUT);
  }

  /** It is not wanted now. What is written waits there for the next time. */
  public hide(): void {
    this.isWanted.set(false);
  }

  /** It is on the board. */
  public end(): void {
    this.hide();
    this.give('');
  }
}
