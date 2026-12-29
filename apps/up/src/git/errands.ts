import { type NotNow, lastPart } from '@gripterm/core';
import type { Errand, Question } from '@gripterm/protocol';
import type { AboutServers } from './about-servers';
import type { Bringing, End, ToServer } from './to-server';
import { lastWords } from './words';

/** Git tells how far it is many times a second, and nobody reads that quickly. */
const TELL_EVERY_MS = 200;
/** When it says nothing for that long it waits: for the server, or for the person in a window of another program. */
const SILENT_MS = 5000;
/** Every look at whether the files are done starts a program. */
const ASK_EVERY_MS = 1000;
/** No merge takes that long. Whoever git has called for the files hangs, and there is no window any more in which somebody could see it. */
const LONGEST_MERGE_MS = 3_600_000;
const END_OF_A_LINE = /[\r\n]$/u;

type Asked = Omit<Question<'errand'>, 'kind'>;

interface World {
  readonly server: Pick<ToServer, 'check' | 'pull' | 'push'>;
  readonly about: (folder: string) => AboutServers;
  /** The turn of an agent is not over in this folder. */
  readonly works: (folder: string) => boolean;
  /** Something may have changed in this folder. */
  readonly over: (folder: string) => void;
  readonly tell: (errands: readonly Errand[]) => void;
  /** For the day somebody asks what was sent, and when. */
  readonly journal: (line: string) => void;
}

/** One errand from the press of a button on. */
interface Kept {
  /** What the person wants. */
  readonly asked: Asked;
  errand: Errand;
  readonly stop: AbortController;
  /** Until its end; null after that. */
  over: Promise<void> | null;
  /** Files are being changed until this says yes, and half of that would be worse than all of it. Null while nothing changes them. */
  isMerged: Parameters<Bringing['merges']>[0] | null;
  heardAt: number;
  /** A line whose end was not heard yet. */
  begun: string;
  hasNews: boolean;
}

/** What the person wants of servers, one thing at a time in each folder. It does not belong to a page: one that is loaded again finds everything as it is. */
export class Errands {
  private readonly _world: World;
  private readonly _all = new Map<string, Kept>();

  constructor(world: World) {
    this._world = world;
  }

  public get now(): readonly Errand[] {
    return [...this._all.values()].map(({ errand }) => errand);
  }

  public begin(asked: Asked): NotNow | object {
    return this._begin(asked, false);
  }

  /** The person is sure about what they were asked. It is the same once more, whatever is there by now. */
  public goOn(folder: string): NotNow | object {
    const kept = this._all.get(folder.toLowerCase());
    return kept?.errand.state === 'asks' ? this._begin(kept.asked, true) : { refused: 'Nobody asks that any more. Look at it again.' };
  }

  /** Stops it, or takes away how it has ended. */
  public async cancel(folder: string): Promise<NotNow | object> {
    const kept = this._all.get(folder.toLowerCase());
    if (kept === undefined) return {};
    if (kept.over !== null) return await this._stop(kept) ? {} : { refused: 'The files are being changed now, and that goes to its end.' };
    this._all.delete(folder.toLowerCase());
    this._world.tell(this.now);
    return {};
  }

  /** The window is closed. Files that are being changed are done first: git would leave them half changed and locked. */
  public async close(): Promise<void> {
    const since = Date.now();
    await Promise.all([...this._all.values()].map(async (kept) => {
      while (kept.over !== null && !await this._stop(kept)) {
        if (Date.now() - since >= LONGEST_MERGE_MS) kept.stop.abort();
        await new Promise((resolve) => { setTimeout(resolve, ASK_EVERY_MS); });
      }
      await kept.over;
    }));
  }

  /** Whether it could be stopped. When it changes nothing yet that is done before anybody else has a turn, or it might begin to. */
  private async _stop({ isMerged, stop }: Kept): Promise<boolean> {
    if (isMerged !== null && !await isMerged()) return false;
    stop.abort();
    return true;
  }

  private _begin(asked: Asked, isSure: boolean): NotNow | object {
    const key = asked.folder.toLowerCase();
    if ((this._all.get(key)?.over ?? null) !== null) return { refused: 'Something else is under way here. Wait for its end, or stop it.' };
    const kept: Kept = { asked, errand: { folder: asked.folder, what: asked.what, state: 'runs', words: '' }, stop: new AbortController(), over: null, isMerged: null, heardAt: Date.now(), begun: '', hasNews: false };
    this._all.set(key, kept);
    kept.over = this._carryOut(kept, isSure);
    this._world.tell(this.now);
    return {};
  }

  private async _carryOut(kept: Kept, isSure: boolean): Promise<void> {
    const { asked } = kept;
    const clock = setInterval(() => { this._look(kept); }, TELL_EVERY_MS);
    const end = await this._do(kept, isSure).catch((error: unknown): End => ({ state: 'failed', words: error instanceof Error ? error.message : String(error) }));
    clearInterval(clock);
    this._world.journal(`${asked.what} in ${lastPart(asked.folder)}, ${asked.branch}: ${end.state}${end.state === 'failed' ? `, ${end.words}` : ''}`);
    this._settle(kept, end);
  }

  private _settle(kept: Kept, end: End): void {
    Object.assign(kept, { over: null, isMerged: null, errand: { ...kept.errand, ...end } });
    this._world.over(kept.errand.folder);
    this._world.tell(this.now);
  }

  private async _do(kept: Kept, isSure: boolean): Promise<End> {
    const { folder, what, branch, head, servers, theirs } = kept.asked;
    const trip = { root: folder, shown: { branch, head, theirs }, about: this._world.about(folder), stop: kept.stop.signal, hears: (piece: string): void => { this._hear(kept, piece); } };
    const [server = ''] = servers;
    switch (what) {
      case 'check': return await this._world.server.check(trip, servers);
      case 'push': return await this._world.server.push(trip, server);
      case 'pull': return await this._world.server.pull(trip, server, { isSure, works: () => this._world.works(folder), merges: (isMerged) => { kept.isMerged = isMerged; } });
    }
  }

  private _hear(kept: Kept, piece: string): void {
    // Whole lines only: the address of a server may come in two pieces, and with it half a password.
    const lines = `${kept.begun}${piece}`.split(/(?<=[\r\n])/u);
    kept.begun = END_OF_A_LINE.test(lines.at(-1) ?? '') ? '' : lines.pop() ?? '';
    const words = lastWords(lines.join(''));
    // Whoever a hook has left behind may go on to talk.
    if (words === null || kept.over === null) return;
    kept.heardAt = Date.now();
    kept.hasNews = true;
    kept.errand = { ...kept.errand, state: 'runs', words };
  }

  private _look(kept: Kept): void {
    if (kept.errand.state === 'runs' && Date.now() - kept.heardAt >= SILENT_MS) {
      kept.errand = { ...kept.errand, state: 'waits' };
      kept.hasNews = true;
    }
    if (!kept.hasNews) return;
    kept.hasNews = false;
    this._world.tell(this.now);
  }
}
