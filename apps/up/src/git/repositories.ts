import type { NotNow } from '@gripterm/core';
import type { Seen } from './look';

/** One repository is not looked at more often than that, and still less while an agent works in it. */
const PAUSE_MS = 5000;
const PAUSE_WHILE_WORKING_MS = 30_000;
/** So long somebody who asks is kept waiting for a look that has begun. Most of them are over by then. */
const PATIENCE_MS = 300;

interface World {
  readonly look: (root: string, how: { readonly before: Seen | null; readonly count: boolean }) => Promise<NotNow | Seen>;
  /** An agent of this window works there now. */
  readonly works: (root: string) => boolean;
}

/** What is known of one repository. */
export interface Known {
  /** What was seen the last time it could be looked at; null when it never could. */
  readonly seen: Seen | null;
  /** Why the last look has failed, in the words of git. */
  readonly trouble: string | null;
}

interface Kept extends Known {
  readonly root: string;
  seen: Seen | null;
  trouble: string | null;
  /** There is a reason to look again. */
  wanted: boolean;
  lookedAt: number;
  looking: Promise<void> | null;
}

const pause = async (ms: number): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, ms); }); };

/**
 * Remembers what git said of each repository, and asks it again only when there is a reason
 * and not too often: git is a program that has to be started, and a large repository keeps
 * it busy for a second.
 */
export class Repositories {
  private readonly _world: World;
  private readonly _all = new Map<string, Kept>();

  constructor(world: World) {
    this._world = world;
  }

  public of(root: string): Known {
    return this._kept(root);
  }

  /** Something may have changed there. */
  public want(root: string): void {
    this._kept(root).wanted = true;
  }

  /** The same for all that are known, where this is true. */
  public wantWhere(is: (root: string) => boolean): void {
    for (const kept of this._all.values()) if (is(kept.root)) kept.wanted = true;
  }

  /** Looks at it when somebody wants to know and it is time. Tells after how long something new may be known, or null. */
  public async look(root: string): Promise<number | null> {
    const kept = this._kept(root);
    if (this._left(kept) <= 0) this._begin(kept);
    if (kept.looking !== null) await Promise.race([kept.looking, pause(PATIENCE_MS)]);
    if (kept.looking !== null) return PATIENCE_MS;
    return kept.wanted ? Math.max(1, this._left(kept)) : null;
  }

  /** The person has just done something there and wants to see what came of it. */
  public async lookNow(root: string): Promise<void> {
    const kept = this._kept(root);
    kept.wanted = true;
    // One that has begun before that may not have seen it.
    if (kept.looking !== null) await kept.looking;
    this._begin(kept);
    await kept.looking;
  }

  private _left(kept: Kept): number {
    return kept.lookedAt + (this._world.works(kept.root) ? PAUSE_WHILE_WORKING_MS : PAUSE_MS) - Date.now();
  }

  /** Nothing begins without a reason, and nothing twice: somebody else may have waited for the same. */
  private _begin(kept: Kept): void {
    if (kept.looking !== null || !kept.wanted) return;
    kept.wanted = false;
    kept.looking = this._world.look(kept.root, { before: kept.seen, count: !this._world.works(kept.root) }).then((found) => {
      kept.looking = null;
      kept.lookedAt = Date.now();
      kept.trouble = 'refused' in found ? found.refused : null;
      if (!('refused' in found)) kept.seen = found;
    });
  }

  private _kept(root: string): Kept {
    const kept = this._all.get(root.toLowerCase()) ?? { root, seen: null, trouble: null, wanted: true, lookedAt: -Infinity, looking: null };
    this._all.set(root.toLowerCase(), kept);
    return kept;
  }
}
