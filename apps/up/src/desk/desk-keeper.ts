import { type Address, type Agent, type Author, type Deed, type Desk, type Done, type Effect, type Lane, type News, type NotNow, type SentRemarks, type Terminal, boardOf, find, findLeaving, inVain, keyOf, learn, obey, toClose, toCloseAtOnce, toRemember, withDoneBefore, withLanes, withNotesOf } from '@gripterm/core';
import type { ProgramLetter, ScreenPart, Size, WordsView } from '@gripterm/protocol';
import type { Ready } from '../programs/prepare';
import type { Conversations } from '../storage/conversations';
import { here } from '../system/here';
import type { Place } from '../terminals/place';
import { Lines, lineOf } from '../terminals/put-in';
import { InTurn } from './in-turn';
import { LastWords } from './last-words';
import { Starting } from './starting';
import { Stops } from './stops';
import { Teller } from './teller';
import { Whereabouts } from './whereabouts';

/** What a page is told about its command. */
export type Answer = Omit<Extract<ProgramLetter, { readonly kind: 'answer' }>, 'id' | 'kind'>;

/** What a place tells about its terminal. */
export type PlaceHears = Pick<ConstructorParameters<typeof Place>[0], 'asks' | 'gave' | 'learn'>;
type Stage = Pick<Place, 'called' | 'close' | 'isInUse' | 'look' | 'paste' | 'quietMs' | 'resize' | 'run' | 'seen' | 'type' | 'unwatch' | 'watch'>;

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
  /** A message with these has left the line of its agent. */
  readonly haveLeft?: (remarks: SentRemarks) => void;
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
/** With these a program is to run in a folder that may be gone. */
const STARTS_ONE: ReadonlySet<Deed['kind']> = new Set(['go-on', 'open', 'open-again']);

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
  private readonly _starting: Starting;
  private readonly _stops = new Stops(inVain, (terminal) => { this.learn(terminal, { kind: 'in-vain' }); });
  /** Not one the person has before them: they may read it without moving anything. */
  private readonly _closings = new Stops((desk) => toClose(desk).filter((one) => !this.isInView(one)), (terminal) => { this._closeByItself(terminal); });
  private _desk: Desk;
  private _size: Size | null = null;
  /** Those that are closed when their time is over. */
  private readonly _leaving = new Map<string, ReturnType<typeof setTimeout>>();
  /** Looks once more whether what an agent wants closed is still in use. */
  private _wanted: ReturnType<typeof setTimeout> | undefined;
  private _over = false;

  constructor(desk: Desk, world: World) {
    this._desk = desk;
    this._world = world;
    const around = { agent: (kind: string): Agent | undefined => this._agent(kind), stage: (address: Address): Stage => this._placeOf(address), learn: (address: Address, news: News): void => { this.learn(address, news); } };
    this._teller = new Teller({ ...around, desk: () => this._desk, inViewMs: (address) => this._person.inViewMs(address), send: async (address, text) => await this._send(address, text) });
    this._starting = new Starting({ ...around, find: (address) => this._find(address), prepare: world.prepare });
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
      this._starting.later(terminal);
    }
    this._starting.next();
  }

  /** So much room there is for a terminal on the page that shows it. */
  public room(size: Size): void {
    this._size = size;
    for (const key of new Set([...this._looking.values()].flatMap((keys) => [...keys]))) this._places.get(key)?.resize(size);
    this._starting.open();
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
    this._starting.hears(address, news);
  }

  /** This was called done before, and has only now been read. */
  public recall(done: readonly Done[]): void {
    if (!this._over) this._become(withDoneBefore(this._desk, done));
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

  /** Something is sent to its agent that does not come by its line. */
  public called(address: Address): void {
    this._places.get(keyOf(address))?.called();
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
    this._starting.stop();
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
      case 'type': if (!this._starting.keeps(effect.terminal, effect.text)) this._places.get(key)?.type(effect.text); break;
      case 'close-later': this._leaving.set(key, setTimeout(() => { void this.command(BY_ITSELF, { kind: 'close', terminal: effect.terminal }); }, effect.afterMs)); break;
      case 'stay': this._stays(key); break;
      case 'stop': this._stop(effect.terminal); break;
    }
    return null;
  }

  /** The terminal may be gone by now. */
  private async _doWith(effect: Extract<Effect, { kind: 'put' | 'start' }>, terminal?: Terminal): Promise<string | null> {
    if (terminal && effect.kind === 'put') return await (effect.send ? this._send(terminal.address, effect.text, effect.remarks) : this._put(terminal.address, effect.text, false));
    if (terminal && effect.kind === 'start') void this._starting.start(terminal);
    return null;
  }

  private _stop(terminal: Address): void {
    const key = keyOf(terminal);
    this._stays(key);
    this._places.get(key)?.close();
    this._places.delete(key);
    this._words.forget(terminal);
    this._starting.forget(terminal);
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
  private async _put(address: Address, text: string, send: boolean): Promise<string | null> {
    return await this._lines.put(keyOf(address), lineOf(this._placeOf(address), this._agent(this._find(address)?.agent ?? '')), text, send);
  }

  /** What waits there may be these words. Nobody sends them once more while they are on their way, and what has come of them is known. */
  private async _send(address: Address, text: string, about?: SentRemarks): Promise<string | null> {
    const { toSend = null } = this._find(address) ?? {};
    const remarks = about ?? (toSend?.text === text ? toSend.remarks : undefined);
    this.learn(address, { kind: 'words-leave', text });
    const refused = await this._put(address, text, true);
    if (refused === null && remarks !== undefined) this._world.haveLeft?.(remarks);
    this.learn(address, refused === null ? { kind: 'words-sent', text } : { kind: 'words-stay', text, why: refused });
    return refused;
  }

  /** Nobody is told of an end that the person has before them, not even for a moment. */
  private _seen(desk: Desk): Desk {
    return this._person.inView.reduce((now, terminal) => learn(now, terminal, { kind: 'looked' }, Date.now()), desk);
  }

  private _placeOf(address: Address): Stage {
    const key = keyOf(address);
    const place = this._places.get(key) ?? this._world.place(this._size ?? USUAL_SIZE, {
      learn: (news, words) => { if (news.kind === 'ended') void this._starting.ends(address, news); else this.learn(address, news, words); },
      asks: (words) => { this._words.ask(address, words); this._world.changed(this._desk, this.words); },
      gave: (command, isFirst) => { this._follow({ kind: 'by-command', terminal: address, command, isFirst }); },
    }, address);
    this._places.set(key, place);
    return place;
  }

  /** At once, so that everything that is learned next knows where the card stands. */
  private _follow(deed: Extract<Deed, { kind: 'by-command' }>): void {
    const outcome = this._over ? null : this._obey(THE_PERSON_HERE, deed);
    if (outcome?.kind === 'done') this._become(outcome.desk);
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
