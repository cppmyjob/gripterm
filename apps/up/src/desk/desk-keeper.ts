import { type Address, type Agent, type Author, type Deed, type Desk, type Effect, type News, type NotNow, type Terminal, find, findLeaving, keyOf, learn, obey } from '@gripterm/core';
import type { ScreenPart, Size } from '@gripterm/protocol';
import type { Ready } from '../programs/prepare';
import type { Place } from '../terminals/place';
import { putIn } from '../terminals/put-in';

/** What a page is told about its command. */
export interface Answer {
  readonly refused: string | null;
  readonly opened: Address | null;
}

type Stage = Pick<Place, 'close' | 'look' | 'paste' | 'resize' | 'run' | 'seen' | 'type' | 'unwatch' | 'watch'>;

interface World {
  readonly agents: readonly Agent[];
  readonly prepare: (agent: Agent, terminal: Terminal) => Promise<NotNow | Ready>;
  readonly cannotStart: (agent: Agent, folder: string) => Promise<string | null>;
  readonly place: (size: Size, learn: (news: News) => void, whose: Address) => Stage;
  readonly save: (desk: Desk) => void;
  readonly changed: (desk: Desk) => void;
}

/** Until a page has said how much room it has. */
const USUAL_SIZE: Size = { cols: 120, rows: 30 };
const AT_ONCE = 2;
/** One that has not said a word by then may be asking something, and the others should not wait for the answer. */
const LONGEST_START_MS = 10_000;
const THE_PERSON_HERE: Author = { kind: 'person', at: 'here' };

/**
 * Holds the desk. The core decides, this does what was decided: starts and stops
 * programs, remembers the list, tells whoever looks.
 */
export class DeskKeeper {
  private readonly _world: World;
  private readonly _places = new Map<string, Stage>();
  /** Which pages look at which terminals, by the page. */
  private readonly _looking = new Map<string, Set<string>>();
  private _desk: Desk;
  private _size: Size | null = null;
  /** What was typed into those whose program is not there yet. It gets it with its first breath, as in any terminal. */
  private readonly _early = new Map<string, string>();
  /** Those that are closed when their time is over. */
  private readonly _leaving = new Map<string, ReturnType<typeof setTimeout>>();
  /** Already "starting" on the desk, and waiting for their turn. */
  private readonly _queue: Address[] = [];
  /** Those being started from the queue, and how each of them stops being one. */
  private readonly _starting = new Map<string, ReturnType<typeof setTimeout>>();
  private _over = false;

  constructor(desk: Desk, world: World) {
    this._desk = desk;
    this._world = world;
  }

  public get desk(): Desk {
    return this._desk;
  }

  public async command(by: Author, deed: Deed): Promise<Answer> {
    const refused = await this._whyNot(by, deed);
    if (refused !== null) return { refused, opened: null };
    // The desk may have changed while the folder was looked at.
    const outcome = this._obey(by, deed);
    if (outcome.kind === 'refused') return { refused: outcome.why, opened: null };
    this._become(outcome.desk);
    const [whyNot = null] = await Promise.all(outcome.effects.map(async (effect) => await this._do(effect)));
    return { refused: whyNot, opened: outcome.opened };
  }

  /**
   * Starts the programs of these terminals again: a few at a time, and only when it
   * is known how big they have to be. Until then they count as starting, so they
   * are not forgotten if the window is closed first.
   */
  public raise(terminals: readonly Address[]): void {
    for (const terminal of terminals) {
      const outcome = this._obey(THE_PERSON_HERE, { kind: 'restart', terminal, fresh: false });
      if (outcome.kind === 'refused') continue;
      this._become(outcome.desk);
      this._early.set(keyOf(terminal), '');
      this._queue.push(terminal);
    }
    this._startNext();
  }

  /** So much room there is for a terminal on the page that shows it. */
  public room(size: Size): void {
    this._size = size;
    for (const key of new Set([...this._looking.values()].flatMap((keys) => [...keys]))) this._places.get(key)?.resize(size);
    this._startNext();
  }

  public watch(page: string, address: Address, send: (part: ScreenPart) => void): void {
    if (find(this._desk, address) === undefined) return;
    const place = this._placeOf(address);
    const keys = this._looking.get(page) ?? new Set();
    this._looking.set(page, keys.add(keyOf(address)));
    if (this._size !== null) place.resize(this._size);
    place.watch(page, send);
  }

  public unwatch(page: string, address: Address): void {
    this._looking.get(page)?.delete(keyOf(address));
    this._places.get(keyOf(address))?.unwatch(page);
  }

  public seen(page: string, address: Address, chars: number): void {
    this._places.get(keyOf(address))?.seen(page, chars);
  }

  /** Something has become known about a terminal. */
  public learn(address: Address, news: News): void {
    if (this._over) return;
    this._become(learn(this._desk, address, news, Date.now()));
    if (this._find(address)?.state.kind !== 'starting') this._started(keyOf(address));
  }

  /** The page is gone. */
  public leave(page: string): void {
    for (const key of this._looking.get(page) ?? []) this._places.get(key)?.unwatch(page);
    this._looking.delete(page);
  }

  /** Remembers who was running, and only then stops them. */
  public close(): void {
    if (this._over) return;
    this._world.save(this._desk);
    this._over = true;
    for (const timer of this._leaving.values()) clearTimeout(timer);
    for (const place of this._places.values()) place.close();
  }

  private _obey(by: Author, deed: Deed): ReturnType<typeof obey> {
    return obey(this._desk, { by, deed }, { now: Date.now(), agents: this._world.agents.map(({ kind }) => kind) });
  }

  /** The rules first and the disk after them: a stranger does not learn which folders there are. */
  private async _whyNot(by: Author, deed: Deed): Promise<string | null> {
    if (this._over) return 'Gripterm is closing.';
    const outcome = this._obey(by, deed);
    if (outcome.kind === 'refused') return outcome.why;
    const agent = deed.kind === 'open' ? this._agent(deed.agent) : undefined;
    return agent === undefined || deed.kind !== 'open' ? null : await this._world.cannotStart(agent, deed.folder);
  }

  /** Also one that is leaving: its program has to be there if it comes back. */
  private _find(address: Address): Terminal | undefined {
    return find(this._desk, address) ?? findLeaving(this._desk, address)?.terminal;
  }

  private _agent(kind: string): Agent | undefined {
    return this._world.agents.find((agent) => agent.kind === kind);
  }

  /** Tells why it could not be done, as far as that is known at once. */
  private async _do(effect: Effect): Promise<string | null> {
    const key = keyOf(effect.terminal);
    const terminal = find(this._desk, effect.terminal);
    switch (effect.kind) {
      case 'put': return terminal === undefined ? null : await this._put(terminal, effect);
      case 'start': if (terminal !== undefined) void this._start(terminal); break;
      case 'type': this._type(key, effect.text); break;
      case 'close-later': this._leaving.set(key, setTimeout(() => { void this.command(THE_PERSON_HERE, { kind: 'close', terminal: effect.terminal }); }, effect.afterMs)); break;
      case 'stay': this._stays(key); break;
      case 'stop':
        this._stays(key);
        this._places.get(key)?.close();
        this._places.delete(key);
        this._early.delete(key);
        this._started(key);
    }
    return null;
  }

  /** It is not closed later: it has come back, or it is closed now. */
  private _stays(key: string): void {
    clearTimeout(this._leaving.get(key));
    this._leaving.delete(key);
  }

  /** The state on the desk may be older than the screen, so the agent looks at that first. */
  private async _put(terminal: Terminal, { text, send }: Extract<Effect, { kind: 'put' }>): Promise<string | null> {
    const [place, agent] = [this._placeOf(terminal.address), this._agent(terminal.agent)];
    return await putIn({
      look: async () => agent?.line(await place.look()) ?? null,
      paste: (words) => { place.paste(words); },
      enter: () => { place.type('\r'); },
    }, text, send);
  }

  private _type(key: string, text: string): void {
    const early = this._early.get(key);
    if (early === undefined) this._places.get(key)?.type(text);
    else this._early.set(key, early + text);
  }

  private async _start(terminal: Terminal): Promise<void> {
    const { address } = terminal;
    const key = keyOf(address);
    if (!this._early.has(key)) this._early.set(key, '');
    const ready = await this._prepare(terminal).catch((error: unknown): NotNow => ({ refused: error instanceof Error ? error.message : String(error) }));
    const early = this._early.get(key) ?? '';
    this._early.delete(key);
    if (this._over || this._find(address) === undefined) return;
    if ('refused' in ready) { this.learn(address, { kind: 'ended', code: null, why: ready.refused }); return; }
    if (ready.launch.conversation !== null) this.learn(address, { kind: 'conversation', id: ready.launch.conversation });
    const place = this._placeOf(address);
    place.run(ready.program, { follow: ready.launch.follow, ask: ready.ask, line: ready.line });
    if (early !== '') place.type(early);
  }

  private async _prepare(terminal: Terminal): Promise<NotNow | Ready> {
    const agent = this._agent(terminal.agent);
    // The list may come from a newer program.
    return agent === undefined ? { refused: `This program does not know the agent "${terminal.agent}".` } : await this._world.prepare(agent, terminal);
  }

  private _placeOf(address: Address): Stage {
    const key = keyOf(address);
    const place = this._places.get(key) ?? this._world.place(this._size ?? USUAL_SIZE, (news) => { this.learn(address, news); }, address);
    this._places.set(key, place);
    return place;
  }

  private _become(desk: Desk): void {
    if (desk === this._desk) return;
    this._desk = desk;
    this._world.save(desk);
    this._world.changed(desk);
  }

  private _startNext(): void {
    while (this._size !== null && !this._over && this._starting.size < AT_ONCE) {
      const next = this._queue.shift();
      if (next === undefined) return;
      const terminal = this._find(next);
      if (terminal === undefined) continue;
      const key = keyOf(next);
      this._starting.set(key, setTimeout(() => { this._started(key); }, LONGEST_START_MS));
      void this._start(terminal);
    }
  }

  /** Its place in the queue is free: it has said something, or has gone, or has been silent for too long. */
  private _started(key: string): void {
    clearTimeout(this._starting.get(key));
    if (this._starting.delete(key)) this._startNext();
  }
}
