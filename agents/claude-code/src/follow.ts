import type { AgentNews, Launch, Running } from '@gripterm/core';
import { LISTING, type Listed, WITH_THE_VIEW, readListing, stateOf } from './listing';

type State = Extract<AgentNews, { kind: 'state' }>['state'];
type Mark = 'rest' | 'work';

/** The title begins with a sign: a star at rest, a turning half-moon at work. After it comes the name of the conversation. */
function markOf(title: string): Mark | null {
  if (title.startsWith('\u2733')) return 'rest';
  return /^[\u25D0-\u25D3]/u.test(title) ? 'work' : null;
}

/** The listing is up to 0.2 s behind the mark. After so many questions it is right and the mark is not. */
const AGREE = { afterMs: 250, times: 4 };
/** Nothing but the listing tells of a refusal. It does so at once, and the second look is for a busy computer. Both are counted from the key. */
const TYPED = { firstMs: 300, secondMs: 700 };
/** The mark tells more than a screen that moves: a status line alone may move it every two seconds. */
const MOVED = { withMarkMs: 30_000, withoutMs: 2000 };
const FAILED = { afterMs: 500, times: 3, thenMs: 5000 };
const MISSING = { afterMs: 1000, once: 2, never: 5 };
/** The program writes down the number of a new conversation first, and up to 0.2 s later the name it has made up for it. */
const NAMED_WITHIN_MS = 1000;
/** It makes copies of a repository for itself, and they are in there. */
const COPY = /^(.+)[\\/]\.claude[\\/]worktrees[\\/]/u;

/** A copy of the repository it was working in. It finds back there by itself, and the copy may be gone by then. */
function isOwnCopy(folder: string, before: string): boolean {
  const repository = COPY.exec(folder)?.[1];
  // Windows does not tell a big letter from a small one in a path.
  return repository !== undefined && `${before}\\`.toLowerCase().startsWith(`${repository}\\`.toLowerCase());
}

/**
 * Only the listing says what the program is doing. The title, the screen and the
 * person are reasons to look at it: each look starts a program, so there has to
 * be a reason.
 */
class Follower {
  private readonly _running: Running;
  private readonly _tell: (news: AgentNews) => void;

  private _mark: Mark | null = null;
  /** The title has shown a sign of work that we know. */
  private _hasWorked = false;
  private _state: State | null = null;
  private _conversation: string | null = null;
  private _folder: string | null = null;
  private _name: string | null = null;
  /** Until then a name is that of the conversation that has just begun; null when none has. */
  private _namedBy: number | null = null;
  /** What the title says behind its mark. */
  private _words: string | null = null;
  private _pid: number;

  private _asking = false;
  private _again = false;
  private _over = false;
  private _askedAt = -Infinity;
  private _next: { readonly at: number; readonly timer: ReturnType<typeof setTimeout> } | null = null;

  private _seen = false;
  private _missing = 0;
  private _failures = 0;
  private _disputes = 0;
  /** What the listing said against the mark until it was believed. */
  private _believed: string | null = null;
  /** The last key that is still waiting for its second look. */
  private _typedAt: number | null = null;
  /** The person has typed, and the screen has not come to rest since. */
  private _hasTyped = false;

  constructor(running: Running, tell: (news: AgentNews) => void) {
    this._running = running;
    this._tell = tell;
    this._pid = running.pid;
    running.onTitle((title) => { this._titled(markOf(title), title.slice(1).trim()); });
    running.onFlow((flow) => { this._moved(flow); });
    running.onTyped(() => { this._typed(); });
  }

  public stop(): void {
    this._over = true;
    clearTimeout(this._next?.timer);
  }

  private _titled(mark: Mark | null, words: string): void {
    if (mark === null) return;
    // The listing is behind this too.
    if (this._words !== null && this._words !== words) this._askIn(AGREE.afterMs);
    this._words = words;
    if (mark === this._mark) return;
    this._mark = mark;
    this._hasWorked ||= mark === 'work';
    this._disputes = 0;
    this._believed = null;
    this._ask();
  }

  private _moved(flow: 'moves' | 'quiet'): void {
    // What the person has asked for is done, and it may be a move to another folder. The title says nothing about that.
    if (flow === 'quiet' && this._hasTyped) { this._hasTyped = false; this._ask(); return; }
    const pause = this._mark === null ? MOVED.withoutMs : MOVED.withMarkMs;
    this._askIn(this._askedAt + pause - Date.now());
  }

  private _typed(): void {
    this._hasTyped = true;
    if (this._state?.kind !== 'waiting') return;
    this._typedAt = Date.now();
    this._askIn(TYPED.firstMs);
  }

  /** The earlier of two plans wins. */
  private _askIn(ms: number): void {
    if (this._over) return;
    if (ms <= 0) { this._ask(); return; }
    const at = Date.now() + ms;
    if (this._next !== null && this._next.at <= at) return;
    clearTimeout(this._next?.timer);
    this._next = { at, timer: setTimeout(() => { this._next = null; this._ask(); }, ms) };
  }

  private _ask(): void {
    if (this._over) return;
    if (this._asking) { this._again = true; return; }
    this._asking = true;
    this._askedAt = Date.now();
    void this._running.ask(LISTING, WITH_THE_VIEW).then((printed) => {
      this._asking = false;
      if (this._over) return;
      this._judge(readListing(printed));
      if (!this._again) return;
      this._again = false;
      this._ask();
    });
  }

  private _judge(listing: readonly Listed[] | null): void {
    if (listing === null) { this._failed(); return; }
    this._failures = 0;
    // A program that has started itself anew has another number and the same conversation.
    const mine = listing.find(({ pid }) => pid === this._pid) ?? listing.find(({ sessionId }) => sessionId !== null && sessionId === this._conversation);
    if (mine === undefined) { this._notListed(); return; }
    this._seen = true;
    this._missing = 0;
    this._pid = mine.pid ?? this._pid;
    this._noticeConversation(mine);
    this._noticeFolder(mine.cwd);
    if (this._isBehind(mine.status)) return;
    const state = this._meantBy(mine);
    if (state !== null) this._accept(state);
  }

  /** Null while neither the title nor the listing has said a word: it is still starting, or asks something before it does. */
  private _meantBy(mine: Listed): State | null {
    if (mine.status === null && this._mark === null) return null;
    // Its turn is over, and a command it has left in the background goes on: a build, or a server for the whole day.
    return mine.status === 'busy' && this._mark === 'rest' && this._hasWorked ? { kind: 'background' } : stateOf(mine);
  }

  /** A name that comes with another conversation was made up by the program, or belongs to that one. The first one is ours. */
  private _noticeConversation({ sessionId, name }: Listed): void {
    if (sessionId !== null && sessionId !== this._conversation) {
      this._conversation = sessionId;
      this._tell({ kind: 'conversation', id: sessionId });
      this._namedBy = this._askedAt + NAMED_WITHIN_MS;
    }
    if (name !== null && name !== this._name) {
      if (this._namedBy === null) this._tell({ kind: 'name', name });
      this._name = name;
    }
    if (this._namedBy === null) return;
    // The look that comes after that moment is the last one that tells how the conversation was called in the beginning.
    if (this._askedAt >= this._namedBy) this._namedBy = null;
    else this._askIn(this._namedBy - Date.now());
  }

  /** The person can move it with /cd. The first folder is no news: we have started it there. */
  private _noticeFolder(folder: string | null): void {
    if (folder === null || folder === this._folder) return;
    if (this._folder !== null && !isOwnCopy(folder, this._folder)) this._tell({ kind: 'folder', folder });
    this._folder = folder;
  }

  /** The record has no state yet, or it says something else than the mark. */
  private _isBehind(status: string | null): boolean {
    const agrees = status !== null && (this._mark === null || (this._mark === 'work') === (status === 'busy'));
    if (agrees || (status !== null && status === this._believed)) { this._disputes = 0; return false; }
    if (this._disputes < AGREE.times) {
      this._disputes += 1;
      this._askIn(AGREE.afterMs);
      return true;
    }
    this._disputes = 0;
    this._believed = status;
    return false;
  }

  private _accept(state: State): void {
    this._become(state);
    if (state.kind !== 'waiting' || this._typedAt === null) return;
    this._askIn(this._typedAt + TYPED.secondMs - Date.now());
    this._typedAt = null;
  }

  private _failed(): void {
    this._failures += 1;
    const enough = this._failures >= FAILED.times;
    if (enough || this._state === null) this._become({ kind: 'unclear' });
    this._askIn(enough ? FAILED.thenMs : FAILED.afterMs);
  }

  /** It asks something before it starts, or it has just ended, or the listing does not know it. */
  private _notListed(): void {
    if (!this._seen && this._mark === null) return;
    this._missing += 1;
    const enough = this._missing >= (this._seen ? MISSING.once : MISSING.never);
    if (enough) this._become({ kind: 'unclear' });
    this._askIn(enough ? FAILED.thenMs : MISSING.afterMs);
  }

  private _become(state: State): void {
    const before = this._state;
    this._state = state;
    const same = before?.kind === state.kind && (state.kind !== 'waiting' || before.kind !== 'waiting' || before.about === state.about);
    if (!same) this._tell({ kind: 'state', state });
  }
}

export const follow: Launch['follow'] = (running, tell) => {
  const follower = new Follower(running, tell);
  return () => { follower.stop(); };
};
