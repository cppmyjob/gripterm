import { type Address, type Agent, type Author, type Deed, type Desk, type Effect, type Lane, type News, type NotNow, type Terminal, type TerminalState, boardOf, find, findLeaving, inVain, keyOf, learn, obey, toClose, toCloseAtOnce, toRemember, withLanes, withNotesOf } from '@gripterm/core';
import type { ProgramLetter, ScreenPart, Size, WordsView } from '@gripterm/protocol';
import type { Ready } from '../programs/prepare';
import type { Conversations } from '../storage/conversations';
import { here } from '../system/here';
import type { Place } from '../terminals/place';
import { Lines, lineOf } from '../terminals/put-in';
import { InTurn } from './in-turn';
import { LastWords } from './last-words';
import { StartQueue } from './start-queue';
import { Stops } from './stops';
import { Teller } from './teller';
import { Whereabouts } from './whereabouts';

/** What a page is told about its command. */
export type Answer = Omit<Extract<ProgramLetter, { readonly kind: 'answer' }>, 'id' | 'kind'>;

/** What a place tells about its terminal. */
export type PlaceHears = Pick<ConstructorParameters<typeof Place>[0], 'asks' | 'learn'>;
type Stage = Pick<Place, 'close' | 'isInUse' | 'look' | 'paste' | 'quietMs' | 'resize' | 'run' | 'seen' | 'type' | 'unwatch' | 'watch'>;

interface World {
  readonly agents: readonly Agent[];
  /** `hasDoor` says that the agent may hear where Gripterm is. */
  readonly prepare: (agent: Agent, terminal: Terminal, hasDoor: boolean) => Promise<NotNow | Ready>;
  readonly cannotStart: (agent: Agent, wanted: { readonly folder: string; readonly words: string }) => Promise<string | null>;
  /** The conversation somebody wants to go on with is gone. */
  readonly isLost: (desk: Desk, deed: Deed) => boolean;
  readonly place: (size: Size, hears: PlaceHears, whose: Address) => Stage;
  /** Remembers what was noted about a conversation when no terminal is in it any more. */
  readonly conversations: Pick<Conversations, 'keep' | 'notesOf'>;
  readonly save: (desk: Desk) => void;
  /** Writes down what the person has changed of the workflows. Null when it is done, or why not. */
  readonly keepWorkflows: (before: readonly Lane[], after: readonly Lane[]) => string | null;
  /** Before that the files of those that go are thrown away: that may take a while. */
  readonly throwAway?: (before: readonly Lane[], after: readonly Lane[]) => Promise<string | null>;
  /** `words` are the last ones of its agents, as far as they stand in the list. They go nowhere but to a page. */
  readonly changed: (desk: Desk, words: readonly WordsView[]) => void;
}

/** The last step on the second desk is none of the first. */
const hasNewStep = (before: Desk, after: Desk): boolean => { const last = boardOf(after).steps.at(-1); return last !== undefined && !boardOf(before).steps.includes(last); };
/** Also one that is leaving: its program has to be there if it comes back. */
const terminalOn = (desk: Desk, address: Address): Terminal | undefined => find(desk, address) ?? findLeaving(desk, address)?.terminal;

/** Until a page has said how much room it has. */
const USUAL_SIZE: Size = { cols: 120, rows: 30 };
const LOOK_AGAIN_MS = 500;
const THE_PERSON_HERE: Author = { kind: 'person', at: 'here' };
/** What the program closes the person has not closed, and does not take back as a step of theirs. */
const BY_ITSELF: Author = { kind: 'rule', name: 'closes by itself' };
/** Before it is there an agent may ask something, whether it may work in this folder for example. What nobody can read is no proof either. */
const NOT_THERE_YET: ReadonlySet<TerminalState['kind']> = new Set(['starting', 'unclear', 'waiting']);
/** With these a program is to run in a folder that may be gone. */
const STARTS_ONE: ReadonlySet<Deed['kind']> = new Set(['go-on', 'open']);

/**
 * Holds the desk. The core decides, this does what was decided: starts and stops
 * programs, remembers the list, tells whoever looks.
 */
export class DeskKeeper {
  private readonly _world: World;
  private readonly _places = new Map<string, Stage>();
  /** Which pages look at which terminals, by the page. */
  private readonly _looking = new Map<string, Set<string>>();
  private readonly _person = new Whereabouts();
  private readonly _words = new LastWords();
  private readonly _lines = new Lines();
  private readonly _inTurn = new InTurn();
  private readonly _teller: Teller;
  private readonly _stops = new Stops(inVain, (terminal) => { this.learn(terminal, { kind: 'in-vain' }); });
  /** Not one the person has before them: they may read it without moving anything. */
  private readonly _closings = new Stops((desk) => toClose(desk).filter((one) => !this.isInView(one)), (terminal) => { this._closeByItself(terminal); });
  private _desk: Desk;
  private _size: Size | null = null;
  /** What was typed into those whose program is not there yet. It gets it with its first breath, as in any terminal. */
  private readonly _early = new Map<string, readonly string[]>();
  /** Whose programs were started with the words they are to begin with. They have them when they are there. */
  private readonly _given = new Set<string>();
  /** Whose programs were told where Gripterm is and have not come up yet, and which kinds of agents may not hear of it on this computer. */
  private readonly _hasDoor = new Set<string>();
  private readonly _forbidden = new Set<string>();
  /** Those that are closed when their time is over. */
  private readonly _leaving = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly _queue = new StartQueue((address) => {
    const terminal = this._find(address);
    if (terminal !== undefined) void this._start(terminal);
    return terminal !== undefined;
  });
  /** Looks once more whether what an agent wants closed is still in use. */
  private _wanted: ReturnType<typeof setTimeout> | undefined;
  private _over = false;

  constructor(desk: Desk, world: World) {
    this._desk = desk;
    this._world = world;
    this._teller = new Teller({ desk: () => this._desk, agent: (kind) => this._agent(kind), stage: (address) => this._placeOf(address), inViewMs: (address) => this._person.inViewMs(address), learn: (address, news) => { this.learn(address, news); } });
  }

  public get desk(): Desk {
    return this._desk;
  }

  public get words(): readonly WordsView[] {
    return this._words.on(this._desk);
  }

  public async command(by: Author, wanted: Deed): Promise<Answer> {
    // What the program does itself is no step of the person. Whoever closes late could close what has come back meanwhile.
    return await (by.kind === 'rule' ? this._does(by, wanted) : this._inTurn.after(wanted, async () => await this._does(by, wanted)));
  }

  /**
   * Starts the programs of these terminals again: a few at a time, and only when it
   * is known how big they have to be. Until then they count as starting, so they
   * are not forgotten if the window is closed first.
   */
  public raise(terminals: readonly Address[]): void {
    for (const terminal of terminals) {
      const outcome = this._obey(THE_PERSON_HERE, { kind: 'restart', terminal, fresh: false, byItself: true });
      if (outcome.kind === 'refused') continue;
      this._become(outcome.desk);
      this._early.set(keyOf(terminal), []);
      this._queue.push(terminal);
    }
    this._queue.next();
  }

  /** So much room there is for a terminal on the page that shows it. */
  public room(size: Size): void {
    this._size = size;
    for (const key of new Set([...this._looking.values()].flatMap((keys) => [...keys]))) this._places.get(key)?.resize(size);
    this._queue.open();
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

  /** Something has become known about a terminal, and with it maybe the words that say why somebody should come. */
  public learn(address: Address, news: News, words: string | null = null): void {
    if (this._over) return;
    const desk = this._seen(learn(this._desk, address, news, Date.now()));
    this._words.hear(address, news, { words, reason: terminalOn(desk, address)?.reason ?? null });
    // Words may come when nothing else changes.
    if (words !== null && desk === this._desk) this._world.changed(desk, this.words);
    this._become(desk);
    this._comesUp(address, news);
  }

  /** The files of the workflows say this now. */
  public lay(lanes: readonly Lane[]): void {
    if (!this._over) this._become(withLanes(this._desk, lanes));
  }

  /** The person has this terminal before them on that page, or none. What ends there meanwhile they see. */
  public view(page: string, terminal: Address | null): void {
    const before = this._person.look(page, terminal);
    const left = before === null ? this._desk : learn(this._desk, before, { kind: 'left' }, Date.now());
    this._become(terminal === null ? left : learn(left, terminal, { kind: 'looked', isComing: true }, Date.now()));
    this._closings.look(this._desk);
    this._closeWanted();
  }

  /** The person has it before them, on whichever page. */
  public isInView(address: Address): boolean {
    return this._person.inViewMs(address) !== null;
  }

  /** On that page the person is in the middle of something with these. */
  public hold(page: string, terminals: readonly Address[]): void {
    this._person.hold(page, terminals);
    this._closeWanted();
  }

  /** The page is gone. */
  public leave(page: string): void {
    this.view(page, null);
    this.hold(page, []);
    for (const key of this._looking.get(page) ?? []) this._places.get(key)?.unwatch(page);
    this._looking.delete(page);
  }

  /** Remembers who was running, and only then stops them. */
  public close(): void {
    if (this._over) return;
    this._world.save(this._desk);
    this._over = true;
    this._teller.stop();
    this._stops.stop();
    this._closings.stop();
    this._queue.stop();
    clearTimeout(this._wanted);
    for (const timer of this._leaving.values()) clearTimeout(timer);
    for (const place of this._places.values()) place.close();
  }

  private async _does(by: Author, wanted: Deed): Promise<Answer> {
    const deed = wanted.kind === 'open' ? { ...wanted, folder: here.oneName(wanted.folder) } : wanted;
    const refused = await this._whyNot(by, deed);
    if (refused !== null) return { refused, opened: null };
    // The desk may have changed while the folder was looked at.
    const outcome = this._obey(by, deed);
    const notKept = outcome.kind === 'refused' ? outcome.why : this._world.keepWorkflows(boardOf(this._desk).lanes, boardOf(outcome.desk).lanes);
    if (outcome.kind === 'refused' || notKept !== null) return { refused: notKept, opened: null };
    const isStep = hasNewStep(this._desk, outcome.desk);
    this._become(outcome.desk);
    const [whyNot = null] = await Promise.all(outcome.effects.map(async (effect) => await this._do(effect)));
    return { refused: outcome.but ?? whyNot, opened: outcome.opened, ...(isStep ? { isStep } : {}) };
  }

  private _obey(by: Author, deed: Deed): ReturnType<typeof obey> {
    const { agents } = this._world;
    return obey(this._desk, { by, deed }, { now: Date.now(), agents: agents.map(({ kind }) => kind), guarded: Object.fromEntries(agents.flatMap(({ kind, guarded }) => (guarded === undefined ? [] : [[kind, guarded]]))), isLost: this._world.isLost(this._desk, deed) });
  }

  /** The rules first and the disk after them: a stranger does not learn which folders there are. */
  private async _whyNot(by: Author, deed: Deed): Promise<string | null> {
    if (this._over) return 'Gripterm is closing.';
    const outcome = this._obey(by, deed);
    if (outcome.kind === 'refused') return outcome.why;
    const [before, after] = [boardOf(this._desk).lanes, boardOf(outcome.desk).lanes];
    if (before !== after) return await this._world.throwAway?.(before, after) ?? null;
    const terminal = outcome.opened === null || !STARTS_ONE.has(deed.kind) ? undefined : find(outcome.desk, outcome.opened);
    return terminal === undefined || find(this._desk, terminal.address) !== undefined ? null : await this._cannotStart(terminal);
  }

  private async _cannotStart({ agent: kind, folder, firstWords }: Terminal): Promise<string | null> {
    const agent = this._agent(kind);
    return agent === undefined ? null : await this._world.cannotStart(agent, { folder, words: firstWords ?? '' });
  }

  private _find(address: Address): Terminal | undefined {
    return terminalOn(this._desk, address);
  }

  private _agent(kind: string): Agent | undefined {
    return this._world.agents.find((agent) => agent.kind === kind);
  }

  /** Tells why it could not be done, as far as that is known at once. */
  private async _do(effect: Effect): Promise<string | null> {
    const key = keyOf(effect.terminal);
    switch (effect.kind) {
      case 'put':
      case 'start': return await this._doWith(effect, find(this._desk, effect.terminal));
      case 'type': this._type(key, effect.text); break;
      case 'close-later': this._leaving.set(key, setTimeout(() => { void this.command(BY_ITSELF, { kind: 'close', terminal: effect.terminal }); }, effect.afterMs)); break;
      case 'stay': this._stays(key); break;
      case 'stop': this._stop(effect.terminal); break;
    }
    return null;
  }

  /** The terminal may be gone by now. */
  private async _doWith(effect: Extract<Effect, { kind: 'put' | 'start' }>, terminal?: Terminal): Promise<string | null> {
    if (terminal && effect.kind === 'put') return await this._put(terminal, effect);
    if (terminal && effect.kind === 'start') void this._start(terminal);
    return null;
  }

  private _stop(terminal: Address): void {
    const key = keyOf(terminal);
    this._stays(key);
    this._places.get(key)?.close();
    this._places.delete(key);
    this._early.delete(key);
    this._words.forget(terminal);
    this._queue.started(key);
  }

  /** Not under the hands of the person: whoever writes there keeps it. */
  private _closeByItself(terminal: Address): void {
    if (this._person.isHeld(terminal) || this._placeOf(terminal).isInUse) this._closings.look(this._desk);
    else void this.command(BY_ITSELF, { kind: 'let-go', terminal });
  }

  /** What an agent wants closed goes at once, but not from under the eyes or the hands of the person. What they have sent a moment ago the agent may not have taken up yet, and then nobody knows of it. */
  private _closeWanted(): void {
    clearTimeout(this._wanted);
    const free = toCloseAtOnce(this._desk).filter((terminal) => !this.isInView(terminal) && !this._person.isHeld(terminal));
    const inUse = free.filter((terminal) => this._placeOf(terminal).isInUse);
    for (const terminal of free) if (!inUse.includes(terminal)) void this.command(BY_ITSELF, { kind: 'close-wanted', terminal });
    if (inUse.length > 0) this._wanted = setTimeout(() => { this._closeWanted(); }, LOOK_AGAIN_MS);
  }

  /** It is not closed later: it has come back, or it is closed now. */
  private _stays(key: string): void {
    clearTimeout(this._leaving.get(key));
    this._leaving.delete(key);
  }

  /** The state on the desk may be older than the screen, so the agent looks at that first. */
  private async _put(terminal: Terminal, { text, send }: Extract<Effect, { kind: 'put' }>): Promise<string | null> {
    return await this._lines.put(keyOf(terminal.address), lineOf(this._placeOf(terminal.address), this._agent(terminal.agent)), text, send);
  }

  /** The next one in the queue can start, and this one gets what was kept for it as soon as it is there. */
  private _comesUp(address: Address, news: News): void {
    if (this._find(address)?.state.kind !== 'starting') this._queue.started(keyOf(address));
    if (news.kind === 'state' && !NOT_THERE_YET.has(news.state.kind)) this._arrives(address);
  }

  /** Nobody is told of an end that the person has before them, not even for a moment. */
  private _seen(desk: Desk): Desk {
    return this._person.inView.reduce((now, terminal) => learn(now, terminal, { kind: 'looked' }, Date.now()), desk);
  }

  private _type(key: string, text: string): void {
    const early = this._early.get(key);
    if (early === undefined) this._places.get(key)?.type(text);
    else this._early.set(key, [...early, text]);
  }

  private async _start(terminal: Terminal): Promise<void> {
    const { address } = terminal;
    const key = keyOf(address);
    if (!this._early.has(key)) this._early.set(key, []);
    const ready = await this._prepare(terminal).catch((error: unknown): NotNow => ({ refused: error instanceof Error ? error.message : String(error) }));
    const early = this._early.get(key) ?? [];
    this._early.delete(key);
    if (this._over || this._find(address) === undefined) return;
    if ('refused' in ready) { this.learn(address, { kind: 'ended', code: null, why: ready.refused }); return; }
    this._isReady(address, ready);
    const place = this._placeOf(address);
    if (ready.hasWords) this._given.add(key);
    if (ready.hasDoor) this._hasDoor.add(key);
    else this._hasDoor.delete(key);
    place.run(ready.program, { follow: ready.launch.follow, ask: ready.ask, reads: ready.reads });
    for (const text of early) place.type(text);
  }

  /** What is known of it before its agent has said a word. */
  private _isReady(address: Address, { launch: { conversation }, works }: Ready): void {
    if (conversation !== null) this.learn(address, { kind: 'conversation', id: conversation });
    if (works !== null) this.learn(address, { kind: 'started-with', works });
  }

  private async _prepare(terminal: Terminal): Promise<NotNow | Ready> {
    const agent = this._agent(terminal.agent);
    // The list may come from a newer program.
    return agent === undefined ? { refused: `This program does not know the agent "${terminal.agent}".` } : await this._world.prepare(agent, terminal, !this._forbidden.has(agent.kind));
  }

  private _placeOf(address: Address): Stage {
    const key = keyOf(address);
    const place = this._places.get(key) ?? this._world.place(this._size ?? USUAL_SIZE, {
      learn: (news, words) => { if (news.kind === 'ended') void this._end(address, news); else this.learn(address, news, words); },
      asks: (words) => { this._words.ask(address, words); this._world.changed(this._desk, this.words); },
    }, address);
    this._places.set(key, place);
    return place;
  }

  /** The agent is there: it has what it was started with, and nobody has forbidden it anything. */
  private _arrives(address: Address): void {
    this._hasDoor.delete(keyOf(address));
    if (this._given.delete(keyOf(address))) this.learn(address, { kind: 'words-taken' });
  }

  /** An administrator may let no agent hear of another door. Then its program ends at once and says so, and it is started without that, as long as this window is open. */
  private async _end(address: Address, news: News): Promise<void> {
    const terminal = this._find(address);
    const agent = terminal !== undefined && this._hasDoor.has(keyOf(address)) ? this._agent(terminal.agent) : undefined;
    const isForbidden = agent?.door?.isForbidden?.(await this._placeOf(address).look()) ?? false;
    if (terminal === undefined || !isForbidden) { this.learn(address, news); return; }
    this._forbidden.add(terminal.agent);
    await this._start(terminal);
  }

  private _become(next: Desk): void {
    if (next === this._desk) return;
    const { conversations } = this._world;
    const desk = withNotesOf(this._desk, next, (agent, id) => conversations.notesOf(agent)(id));
    for (const memory of toRemember(this._desk, desk)) conversations.keep(memory);
    this._desk = desk;
    this._world.save(desk);
    this._world.changed(desk, this.words);
    this._teller.look();
    this._stops.look(desk);
    this._closings.look(desk);
    this._closeWanted();
  }
}
