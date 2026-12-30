import { existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { type Left, sameConversation } from '@gripterm/core';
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
const stemOf = (conversation: string): string => encodeURIComponent(conversation).replaceAll('.', '%2E');
const IS_ONE = /^([^.]+)\.json$/u;

/** Remembers the conversations that terminals have left: each in a small file of its own, and as many as there are. */
export class Conversations {
  private readonly _folder: string;
  private readonly _complain: (words: string) => void;

  constructor(folder: string, complain: (words: string) => void) {
    this._folder = path.join(folder, 'conversations');
    this._complain = complain;
  }

  /** The notes about the conversations of this agent, as they lie there now. Null when there is none. */
  public notesOf(agent: string): (conversation: string) => string | null {
    const names = this._try('read', () => this._names(agent)) ?? [];
    return (conversation) => this._try('read', () => this._read(this._fileOf(agent, conversation, names))?.note ?? null);
  }

  /** A terminal has left it. The later word counts, also when that is none. */
  public keep({ note, ...which }: Left): void {
    this._try('written', () => {
      const file = this._fileOf(which.agent, which.conversation, this._names(which.agent));
      // What is undefined is not written.
      const all = { ...this._read(file), ...which, at: Date.now(), note: note ?? undefined };
      if (Object.entries(all).every(([key, value]) => WHICH.has(key) || value === undefined)) rmSync(file, { force: true });
      else writeWhole(file, `${JSON.stringify(all, null, 2)}\n`);
    });
  }

  /** A disk that refuses costs what was to be remembered, and never the terminal. */
  private _try<Thing>(how: 'read' | 'written', does: () => Thing): Thing | null {
    try {
      return does();
    } catch (error) {
      this._complain(`What was noted about a conversation could not be ${how}: ${String(error)}`);
      return null;
    }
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

  private _read(file: string): Kept | null {
    const { kept, putAside } = readKept(file, isKept, Date.now());
    if (putAside !== null) this._complain(`What was noted about a conversation could not be read. It was put aside: ${putAside}`);
    return kept;
  }
}
