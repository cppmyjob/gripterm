import { type Address, type Agent, type Desk, type News, type Terminal, comesFirst, find, isToTell, keyOf, phraseFor, toTell } from '@gripterm/core';
import type { Place } from '../terminals/place';
import { shows } from '../terminals/put-in';

const EVERY_MS = 100;
/** Enter may have been lost. An agent that only takes its time has done with it by then, and the next one can answer no question. */
const ONCE_MORE_AFTER_MS = 3000;
/** What was sent to an agent has begun a turn by then, or nobody has seen that. */
const BEGINS_WITHIN_MS = 10_000;
/** Whoever has moved nothing for so long does not read any more. */
const READS_FOR_MS = 60_000;
const LONG_AGO = -Infinity;
const TWICE = 2;
/** Far more than any of these texts takes. */
const MOST_ROWS = 10;
const ENTER = '\r';

interface World {
  readonly desk: () => Desk;
  readonly agent: (kind: string) => Agent | undefined;
  readonly stage: (terminal: Address) => Pick<Place, 'isInUse' | 'look' | 'paste' | 'quietMs' | 'type'>;
  /** For so long the person has it before them; null when they have not. */
  readonly inViewMs: (terminal: Address) => number | null;
  readonly learn: (terminal: Address, news: News) => void;
  /** Sends these words of the person, as it does with those that wait for nothing, and tells what has come of it. */
  readonly send: (terminal: Address, text: string) => Promise<unknown>;
}

/** Words of the person from somewhere else in the window. */
interface Theirs {
  readonly kind: 'theirs';
  readonly text: string;
}
/** Words that Gripterm writes there itself. */
interface Ours {
  readonly kind: 'ours';
  readonly text: string;
  /** What is known when it was sent, and when the person has sent it or has taken it away. */
  readonly said: Extract<News, { kind: 'told' | 'words-taken' }>;
  readonly goneWithThePerson: Extract<News, { kind: 'told' | 'words-taken' }>;
}

/** Nothing but the words of the person keeps it back that are begun in the line: `begun`. */
function oursFor(terminal: Terminal, { beginsWith }: Agent): Ours | null {
  const { state, firstWords = null, begun = false } = terminal;
  if (firstWords !== null) return beginsWith === undefined && state.kind === 'idle' && !begun ? { kind: 'ours', text: firstWords, said: { kind: 'words-taken' }, goneWithThePerson: { kind: 'words-taken' } } : null;
  const what = toTell(terminal);
  if (what === null) return null;
  const told = { kind: 'told', what } as const;
  return { kind: 'ours', text: phraseFor(what), said: { ...told, isSent: true }, goneWithThePerson: told };
}
/** Their own words come before those of others. */
function sayingFor(terminal: Terminal, agent: Agent): Ours | Theirs | null {
  const { toSend = null } = terminal;
  if (toSend !== null && toSend.isLeaving !== true && comesFirst(terminal) === null) return { kind: 'theirs', text: toSend.text };
  return oursFor(terminal, agent);
}

const pause = async (): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, EVERY_MS); }); };

/** Looks after a text in the line of an agent until it has left. */
class Watch {
  private readonly _text: string;
  private _isThere = false;
  private _wasThere = false;
  private _gone = 0;
  private _enteredAt = LONG_AGO;

  constructor(text: string) {
    this._text = text;
  }

  public get isSent(): boolean {
    return this._enteredAt !== LONG_AGO;
  }

  public get wantsEnter(): boolean {
    return this._isThere && Date.now() - this._enteredAt >= ONCE_MORE_AFTER_MS;
  }

  /** Enter was pressed a moment ago. */
  public get isOnItsWay(): boolean {
    return this.isSent && !this.wantsEnter;
  }

  public sent(): void {
    this._enteredAt = Date.now();
  }

  /** The line is empty, or hidden after Enter, and is so once more: an agent that draws may hide it for a moment. */
  public hasLeft(line: string | null): boolean {
    this._isThere = shows(line, this._text);
    this._wasThere ||= this._isThere;
    const isGone = this._wasThere && (line === '' || (line === null && this.isSent));
    this._gone = isGone ? this._gone + 1 : 0;
    return this._gone === TWICE;
  }
}

/**
 * Writes to agents what they have to hear when nobody is there to write it: what the person has
 * sent from somewhere else in the window and could not go yet, what came of the terminals they
 * have opened, that another agent has written to them, and what they are to begin with when their
 * program does not take that at its start.
 */
export class Teller {
  private readonly _world: World;
  /** Those somebody is writing to, or waits to. */
  private readonly _busy = new Set<string>();
  /** What was sent to these only a moment ago may still begin a turn. */
  private readonly _sent = new Map<string, ReturnType<typeof setTimeout>>();
  private _isOver = false;

  constructor(world: World) {
    this._world = world;
  }

  /** The desk is another one now. */
  public look(): void {
    for (const { address } of this._world.desk().terminals) if (this._next(address) !== null) void this._tell(address);
  }

  public stop(): void {
    this._isOver = true;
    for (const timer of this._sent.values()) clearTimeout(timer);
  }

  private _find(address: Address): { readonly terminal: Terminal; readonly agent: Agent } | null {
    const terminal = this._isOver ? undefined : find(this._world.desk(), address);
    const agent = terminal === undefined ? undefined : this._world.agent(terminal.agent);
    return terminal === undefined || agent === undefined ? null : { terminal, agent };
  }

  private _next(address: Address): Ours | Theirs | null {
    const found = this._find(address);
    return found === null ? null : sayingFor(found.terminal, found.agent);
  }

  /** Waits until there is room for it, and that may take as long as the person writes there, or reads further up. */
  private async _tell(address: Address): Promise<void> {
    const key = keyOf(address);
    if (this._busy.has(key)) return;
    this._busy.add(key);
    for (let next = this._next(address); next !== null; next = this._next(address)) {
      if (next.kind === 'theirs') await this._send(address, next);
      else if (await this._hasRoom(address, next) && this._next(address)?.text === next.text) await this._write(address, next);
      await pause();
    }
    this._busy.delete(key);
  }

  /** Not while they write in that terminal themselves, or have sent something there a moment ago. Whether its line is free is seen when they go, and if it is not that is told. */
  private async _send(address: Address, { text }: Theirs): Promise<void> {
    if (!this._world.stage(address).isInUse) await this._world.send(address, text);
  }

  /** The person has scrolled up there and reads, or has only just come back to that. What is sent now would take them to the end. */
  private async _isRead(address: Address): Promise<boolean> {
    const stage = this._world.stage(address);
    const inViewMs = this._world.inViewMs(address);
    if (inViewMs === null || Math.min(inViewMs, stage.quietMs) >= READS_FOR_MS) return false;
    const said = this._find(address)?.agent.said(await stage.look()) ?? null;
    return said === null || said.kind === 'scrolled';
  }

  /** Also where it stands already: the terminal was closed and has come back. How the last turn has ended is known, wherever the screen is scrolled to. That it may go on the person has just said themselves. */
  private async _hasRoom(address: Address, { said, text }: Ours): Promise<boolean> {
    const line = await this._lineOf(address);
    return !this._world.stage(address).isInUse && (line === '' || shows(line, text)) && (said.kind === 'words-taken' || said.what.mayGo === true || !await this._isRead(address));
  }

  /** Puts it there once, and presses Enter when it is seen. */
  private async _write(address: Address, saying: Ours): Promise<void> {
    const stage = this._world.stage(address);
    if (!shows(await this._lineOf(address), saying.text)) stage.paste(saying.text, 'gripterm');
    const watch = new Watch(saying.text);
    while (this._isWanted(address, saying) || this._leaves(address, watch)) {
      await pause();
      if (watch.hasLeft(await this._lineOf(address))) {
        // When nobody has pressed Enter and nobody was there the agent has lost it, and it is to be written again.
        if (watch.isSent) this._hasSent(address, saying);
        else if (stage.isInUse) this._world.learn(address, saying.goneWithThePerson);
        return;
      }
      if (watch.wantsEnter && this._mayLeave(address, saying)) { stage.type(ENTER, 'gripterm'); watch.sent(); }
    }
    await this._takeBack(address, saying.text);
  }

  private _hasSent(address: Address, { said }: Ours): void {
    const key = keyOf(address);
    this._world.learn(address, said);
    clearTimeout(this._sent.get(key));
    this._sent.set(key, setTimeout(() => { this._sent.delete(key); this._world.learn(address, { kind: 'no-turn' }); }, BEGINS_WITHIN_MS));
  }

  /** After Enter it is on its way, whatever else there is to tell by then. */
  private _leaves(address: Address, { isOnItsWay }: Watch): boolean {
    return isOnItsWay && (this._find(address)?.terminal.state.kind ?? 'stopped') !== 'stopped';
  }

  /** What is not true any more is not to be sent by anybody. It is taken out of the line, row by row, when nothing of the person stands there. */
  private async _takeBack(address: Address, text: string): Promise<void> {
    const stage = this._world.stage(address);
    let line = await this._lineOf(address);
    if (!shows(line, text)) return;
    for (let row = 0; row < MOST_ROWS && line !== null && line !== '' && !stage.isInUse; row += 1) {
      const { clears } = this._find(address)?.agent ?? {};
      if (clears === undefined) return;
      stage.type(clears, 'gripterm');
      await pause();
      line = await this._lineOf(address);
    }
  }

  private async _lineOf(address: Address): Promise<string | null> {
    const seen = await this._world.stage(address).look();
    return this._find(address)?.agent.line(seen) ?? null;
  }

  /** Its program is still there, and nobody has taken the news away. An answer may have taken the place of what stands in the line. */
  private _isWanted(address: Address, { said, text }: Ours): boolean {
    const terminal = this._find(address)?.terminal;
    if (terminal === undefined || terminal.state.kind === 'stopped') return false;
    return said.kind === 'told' ? isToTell(terminal, text) : terminal.firstWords !== null;
  }

  /** What is begun there now is this. Words of the person that have come since wait for the line, and it is free only when this has left it. */
  private _mayLeave(address: Address, { text }: Ours): boolean {
    const found = this._find(address);
    return found !== null && oursFor({ ...found.terminal, begun: false }, found.agent)?.text === text;
  }
}
