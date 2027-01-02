import { existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { type Memory, sameConversation } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import { readKept, writeWhole } from './whole-file';

/**
 * What a file says of a conversation. It shall be read in years, so a field is only ever added
 * here: none changes its meaning, and those a program does not know it leaves as they are.
 */
interface Kept {
  readonly agent: string;
  readonly conversation: string;
  /** What its terminal was called, where it worked and when it was left. By that somebody knows it when the agent has long forgotten it. */
  readonly name: string;
  readonly folder: string;
  readonly at: number;
  /** The own words of the person about it. Left out when there are none. */
  readonly note?: string | undefined;
}

const { record, text, count, orMissing } = shape;
const isKept = record<Kept>({ agent: text, conversation: text, name: text, folder: text, at: count, note: orMissing(text) });

/** These alone say which conversation it is. Without any other there is nothing to remember. */
const WHICH: ReadonlySet<string> = new Set(['agent', 'conversation', 'name', 'folder', 'at']);

/** A name for a file, whatever the agent calls it. A point stands only before the ending: so nobody takes a file that was put aside, or is only half written, for one of these. */
const stemOf = (conversation: string): string => encodeURIComponent(conversation).replaceAll('.', '%2E').replaceAll('*', '%2A');
const IS_ONE = /^([^.]+)\.json$/u;

/** Somebody may hold the file for a moment, and the person need not hear of that. */
const AGAIN_AFTER_MS = 5000;
const COMPLAINS_AFTER_MS = 60_000;

/** Remembers what was noted about conversations: each in a small file of its own, and as many as there are. */
export class Conversations {
  private readonly _folder: string;
  private readonly _complain: (words: string) => void;
  /** What the disk has refused. It is tried again, and counts more than what lies there. */
  private readonly _late = new Map<string, Memory>();
  private _again: ReturnType<typeof setTimeout> | undefined;
  /** Since when there is something that it has refused. */
  private _lateSince: number | null = null;
  private _isSaid = false;

  constructor(folder: string, complain: (words: string) => void) {
    this._folder = path.join(folder, 'conversations');
    this._complain = complain;
  }

  /** The notes about the conversations of this agent, as they lie there now. Null when there is none. */
  public notesOf(agent: string): (conversation: string) => string | null {
    const names = this._reads(() => this._names(agent), []);
    return (conversation) => {
      const late = [...this._late.values()].find((one) => one.agent === agent && sameConversation(one.conversation, conversation));
      return late === undefined ? this._reads(() => this._kept(this._fileOf(agent, conversation, names))?.note ?? null, null) : late.note;
    };
  }

  /** The later word of the person counts, also when that is none. */
  public keep(memory: Memory): void {
    this._late.set(`${memory.agent} ${memory.conversation}`, memory);
    this._writeAll();
  }

  /** Nobody tries again after this. */
  public end(): void {
    this._writeAll(true);
    clearTimeout(this._again);
  }

  /** A disk that refuses must not cost the terminal, and it is asked again. */
  private _writeAll(isLast = false): void {
    clearTimeout(this._again);
    let why: unknown = null;
    for (const [key, memory] of this._late) {
      try {
        this._write(memory);
        this._late.delete(key);
      } catch (error) {
        why = error;
      }
    }
    if (why === null) [this._lateSince, this._isSaid] = [null, false];
    else this._waits(why, isLast);
  }

  private _waits(why: unknown, isLast: boolean): void {
    this._lateSince ??= Date.now();
    const isLong = isLast || Date.now() - this._lateSince >= COMPLAINS_AFTER_MS;
    if (isLong && !this._isSaid) this._complain(`What was noted about a conversation could not be written: ${String(why)}`);
    this._isSaid ||= isLong;
    this._again = setTimeout(() => { this._writeAll(); }, AGAIN_AFTER_MS);
  }

  private _write({ note, ...which }: Memory): void {
    const file = this._fileOf(which.agent, which.conversation, this._names(which.agent));
    const before = this._kept(file);
    // An agent may tell only the beginning of a number that is known already.
    const conversation = before !== null && before.conversation.length > which.conversation.length ? before.conversation : which.conversation;
    // What is undefined is not written.
    const all = { ...before, ...which, conversation, at: Date.now(), note: note ?? undefined };
    if (Object.entries(all).every(([key, value]) => WHICH.has(key) || value === undefined)) rmSync(file, { force: true });
    else writeWhole(file, `${JSON.stringify(all, null, 2)}\n`);
  }

  private _names(agent: string): readonly string[] {
    const folder = path.join(this._folder, agent);
    return existsSync(folder) ? readdirSync(folder) : [];
  }

  /** Where it lies already, maybe under the beginning of its number, or where it is to lie. */
  private _fileOf(agent: string, conversation: string, names: readonly string[]): string {
    const wanted = stemOf(conversation);
    const there = names.find((name) => { const stem = IS_ONE.exec(name)?.[1]; return stem !== undefined && sameConversation(stem, wanted); });
    return path.join(this._folder, agent, there ?? `${wanted}.json`);
  }

  /** Whoever cannot read what was noted goes without it. */
  private _reads<Thing>(read: () => Thing, none: Thing): Thing {
    try {
      return read();
    } catch (error) {
      this._complain(`What was noted about a conversation could not be read: ${String(error)}`);
      return none;
    }
  }

  private _kept(file: string): Kept | null {
    const { kept, putAside } = readKept(file, isKept, Date.now());
    if (putAside !== null) this._complain(`What was noted about a conversation could not be read. It was put aside: ${putAside}`);
    return kept;
  }
}
