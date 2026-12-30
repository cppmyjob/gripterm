import { statSync } from 'node:fs';
import { type AgentNews, isOfTheFolder, lastPart } from '@gripterm/core';
import { fileOf } from './conversation-file';
import type { Listed } from './listing';
import { type Story, besideIt, readStory } from './story';

export interface Start {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly folder: string;
  /** The conversation it was started with. */
  readonly conversation: string;
  /** That one is to have the name from now on that it was started with. */
  readonly isNamed: boolean;
}

/** One that began so long before the last look is an older one, and the person has gone back to it. The listing may be a moment behind the program. */
const OLDER_BY_MS = 2000;
/** A new one is noticed within a second, and on a busy computer a little later. One that began before that is older too: somebody has begun it in another terminal after the last look here. */
const NOTICED_WITHIN_MS = 5000;
/** The first words are written down a moment after the turn has begun. */
const WORDS = { everyMs: 1000, times: 3 };

const asPart = (text: string): string => text.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, '-');

/** Without a name the program makes one up: that of the folder and two signs. */
function isMadeUp(name: string, folder: string): boolean {
  const [whole, part] = [asPart(name), asPart(lastPart(folder))];
  return isOfTheFolder(name, folder) || (whole.startsWith(part) && /^-[\da-z]{2}$/u.test(whole.slice(part.length)));
}

/** How a file is now; nothing when it is not there. */
function stampOf(file: string): string {
  try {
    const { mtimeMs, size } = statSync(file);
    return `${mtimeMs} ${size}`;
  } catch {
    return '';
  }
}

/** What is known of one conversation, from its files and from the listing. */
class Conversation {
  public readonly id: string;
  private readonly _start: Start;
  private _file: string | null = null;
  private _stamp: string | null = null;
  private _story: Story | null = null;
  /** A name or a title of this one. It is still that when a long text has pushed it out of sight. */
  private _found: string | null = null;
  /** The first ones that were seen: when they are not the first of all, the next look may find others. */
  private _words: string | null = null;

  constructor(id: string, start: Start) {
    this.id = id;
    this._start = start;
    this.read();
  }

  /** What it is called: by a name, by its title, or by the first words. */
  public get name(): string | null {
    return this._found ?? this._words;
  }

  /** Somebody has called it something, or the program has. The first words alone are neither. */
  public get isCalled(): boolean {
    return this._found !== null;
  }

  public get saidAt(): number | null {
    return this._story?.name?.saidAt ?? null;
  }

  public get isBranch(): boolean {
    return this._story?.isBranch === true;
  }

  public isOlderThan(time: number): boolean {
    return this._story !== null && this._story.bornAt < time;
  }

  public read(): void {
    // It may move to the folder of another project with the person.
    if (this._file === null || stampOf(this._file) === '') this._file = fileOf(this.id, this._start.env);
    if (this._file === null) return;
    const stamp = `${stampOf(this._file)} ${stampOf(besideIt(this._file, 'custom-title'))}`;
    if (stamp === this._stamp) return;
    this._stamp = stamp;
    this._story = readStory(this._file, [this._start.folder]);
    if (this._story !== null) this._learn(this._story);
  }

  /** The listing calls it so. Of a long conversation only the program itself may still know the title. */
  public hear(listed: string, cwd: string | null): void {
    const { name = null, title = null, folder = null } = this._story ?? {};
    const folders = [this._start.folder, cwd, folder].filter((one) => one !== null);
    if (name === null && title === null && !folders.some((one) => isMadeUp(listed, one))) this._found = listed;
  }

  private _learn({ name, title, words }: Story): void {
    this._found = name?.words ?? title ?? this._found;
    this._words ??= words;
  }
}

/** What the conversation of one terminal is called, and by whom. The listing says that something is new, and the files say what. */
export class Called {
  private readonly _start: Start;
  private readonly _tell: (news: AgentNews) => void;

  private _now: Conversation;
  /** Nobody has looked yet. */
  private _isFirst = true;
  private _told: { readonly name: string | null; readonly saidAt: number | null } | null = null;
  /** What the listing has said the last time, and when that was. */
  private _listed: { readonly name: string | null; readonly at: number } = { name: null, at: Date.now() };
  /** What it still says of the conversation before. */
  private _stale: string | null = null;
  private _words: ReturnType<typeof setTimeout> | undefined;

  constructor(start: Start, tell: (news: AgentNews) => void) {
    this._start = start;
    this._tell = tell;
    this._now = new Conversation(start.conversation, start);
  }

  /** What the listing says of the terminal, and when it was asked. Answers whether it is in another conversation now: its name may come a moment later. */
  public look({ sessionId, name, cwd, status }: Listed, askedAt: number): boolean {
    if (sessionId === null) return false;
    const before = this._now;
    const now = before.id === sessionId ? before : new Conversation(sessionId, this._start);
    const wentBackAt = now === before ? this._stay() : this._turnTo(now, name, askedAt);
    now.read();
    if (name !== null && name !== this._stale) { this._stale = null; now.hear(name, cwd); }
    this._say(now, wentBackAt);
    this._listed = { name, at: askedAt };
    if (now.name === null && status === 'busy') this._waitForWords(now, WORDS.times);
    return now !== before;
  }

  public stop(): void {
    clearTimeout(this._words);
  }

  /** It is where it was. The first time that is where it was started, so that one is called now as it was started with. */
  private _stay(): null {
    if (this._isFirst && this._start.isNamed) this._tell({ kind: 'knows-name' });
    this._isFirst = false;
    return null;
  }

  /** When the person has gone back to this one; null when it is a new one. */
  private _turnTo(now: Conversation, name: string | null, askedAt: number): number | null {
    const isOld = now.isOlderThan(Math.max(this._listed.at - OLDER_BY_MS, askedAt - NOTICED_WITHIN_MS));
    [this._now, this._told, this._stale, this._isFirst] = [now, null, name === this._listed.name ? name : null, false];
    this._tell({ kind: 'conversation', id: now.id, ...(isOld ? { isOld } : now.isBranch ? {} : { continues: true }) });
    return isOld ? askedAt : null;
  }

  private _say({ name, isCalled, saidAt: givenAt }: Conversation, wentBackAt: number | null): void {
    const saidAt = isCalled && wentBackAt !== null ? wentBackAt : givenAt;
    const before = this._told;
    if (before?.name === name && (saidAt ?? 0) <= (before.saidAt ?? 0)) return;
    this._told = { name, saidAt };
    this._tell({ kind: 'name', name, saidAt });
  }

  /** The file is looked at once more. That starts no program, as a look at the listing does. */
  private _waitForWords(now: Conversation, times: number): void {
    clearTimeout(this._words);
    this._words = setTimeout(() => {
      if (now !== this._now) return;
      now.read();
      this._say(now, null);
      if (now.name === null && times > 1) this._waitForWords(now, times - 1);
    }, WORDS.everyMs);
  }
}
