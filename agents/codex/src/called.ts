import type { AgentNews, Ask } from '@gripterm/core';
import { wholeId } from './conversation-file';
import { type Thread, threadOf } from './threads';
import type { Title } from './title';

/** Its server knows the first words a moment after they were sent. An older version says nothing of them in its title, so they are looked for. */
const WORDS = { afterMs: 1500, times: 2 };
/** Whoever has not answered so often about one conversation is not asked about it any more. */
const GIVEN_UP_AFTER = 3;
/** One that was there so long before the last title is an older one, and the person has gone back to it. Its server counts in seconds. */
const OLDER_BY_MS = 2000;

type Name = Omit<Extract<AgentNews, { kind: 'name' }>, 'kind'>;

interface Start {
  readonly ask: Ask;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The one it was started with; null for a fresh one. */
  readonly conversation: string | null;
}

/** What the conversation of one terminal is called. The title says that something is new, but cuts it, so its server is asked for the whole. */
export class Called {
  private readonly _start: Start;
  private readonly _tell: (news: AgentNews) => void;

  private _id: string | null;
  /** What the title says of the name. */
  private _shown: string | null = null;
  private _told: Name | null = null;
  /** Its server has said that, or nothing was said there yet. When it has not answered, the title has to do for a while. */
  private _isSure = false;
  private _state: string | null = null;
  /** When the person came to this conversation, and when they were seen in the one before the last time. Null for the one it was started with, and as soon as it is known what this one was called then. */
  private _turn: { readonly at: number; readonly after: number } | null = null;
  private _seenAt = Date.now();
  private _failures = 0;
  private _looks = 0;

  private _timer: ReturnType<typeof setTimeout> | undefined;
  private _isAsking = false;
  private _again = false;
  private _over = false;

  constructor(start: Start, tell: (news: AgentNews) => void) {
    this._start = start;
    this._tell = tell;
    this._id = start.conversation;
  }

  /** The title is another one now. Answers whether it is in another conversation. */
  public look({ state, conversation, name }: Title): boolean {
    // Before it has a number there is nothing to ask about.
    if (conversation === null) return false;
    const kind = state?.kind ?? null;
    const isAnother = this._id?.startsWith(conversation) !== true;
    if (isAnother) this._turnTo(conversation);
    const isNew = isAnother || name !== this._shown || this._isDue(kind);
    [this._shown, this._state, this._seenAt] = [name, kind, Date.now()];
    if (isNew) this._wantNow();
    return isAnother;
  }

  public stop(): void {
    this._over = true;
    clearTimeout(this._timer);
  }

  private _turnTo(id: string): void {
    this._turn = { at: Date.now(), after: this._seenAt };
    [this._id, this._told, this._isSure, this._shown, this._failures] = [id, null, false, null, 0];
  }

  /** The first words are there when a turn has begun, and at the latest when it is over. */
  private _isDue(kind: string | null): boolean {
    return (!this._isSure || this._told === null || this._told.name === null) && kind !== this._state;
  }

  private _wantNow(): void {
    this._looks = 0;
    if (this._isAsking) this._again = true;
    else this._question();
  }

  private _question(): void {
    clearTimeout(this._timer);
    this._isAsking = true;
    const { ask, env } = this._start;
    // Before somebody has said something there is no file, and nothing to ask about.
    const id = this._id === null ? null : wholeId(this._id, env);
    const answer = id === null || this._failures >= GIVEN_UP_AFTER ? Promise.resolve(null) : threadOf(ask, id);
    void answer.then((thread) => {
      this._isAsking = false;
      if (this._over) return;
      if (id !== null) this._failures = thread === null ? this._failures + 1 : 0;
      // Something was new while it was asked, and it may be another conversation.
      if (this._again) this._askAgain();
      else this._hear(thread, id === null);
    });
  }

  private _askAgain(): void {
    this._again = false;
    this._question();
  }

  /** `isEmpty` when nothing was said in it yet. When it has words and nobody can tell them, the terminal is called as it was. */
  private _hear(thread: Thread | null, isEmpty: boolean): void {
    const name = thread?.name ?? thread?.words ?? this._shown;
    this._isSure = isEmpty || thread !== null;
    if (name !== null || this._isSure) this._say({ name, saidAt: this._arriveAt(thread) });
    if (name === null && this._state === 'working') this._waitForWords();
  }

  /** Answers when the person has gone back to an older one that was called something by then. First words alone are no name, and whatever it is called later is nobody's word. */
  private _arriveAt(thread: Thread | null): number | null {
    if (this._turn === null || thread === null) return null;
    const { at, after } = this._turn;
    this._turn = null;
    return thread.name !== null && thread.bornAt < after - OLDER_BY_MS ? at : null;
  }

  private _waitForWords(): void {
    if (this._looks >= WORDS.times) return;
    this._looks += 1;
    this._timer = setTimeout(() => { if (!this._isAsking) this._question(); }, WORDS.afterMs);
  }

  /** What was found stays, also when somebody does not find it again. */
  private _say(name: Name): void {
    const { _told: before } = this;
    if (before !== null && (name.name === null || (before.name === name.name && name.saidAt === null))) return;
    this._told = name;
    this._tell({ kind: 'name', ...name });
  }
}
