import { type Address, type Desk, type News, type Order, type Terminal, type TerminalState, find, findLeaving, hasOpened, keyOf, orderFor, phraseFor, wordsOf } from '@gripterm/core';

/** A request is answered after so long, also when there is nothing to do: whoever has sent it gives it up a little later. */
const HOLDS_FOR_MS = 25_000;
/** Whoever does not ask again within this time is not there any more. */
const ASKS_AGAIN_WITHIN_MS = 3000;
/** So long it may take until the program of the one it is for says that it has come. */
const BRINGS_WITHIN_MS = 20_000;
/** What has come to one at rest has begun a turn by then, or nobody has seen that. */
const BEGINS_WITHIN_MS = 10_000;
/** A conversation that was left has another number by then. */
const CHANGES_WITHIN_MS = 100;
/** A program that has not asked by then has no such addition, or asks the person something before it begins. */
const COMES_WITHIN_MS = 30_000;
/** The list knows by then what an agent does now that could not hear something a moment ago. */
const KNOWS_WITHIN_MS = 3000;
/** Whoever has missed something so often in a row is told of it in the line. */
const MOST_MISSED = 3;

const AT_REST: ReadonlySet<TerminalState['kind']> = new Set(['background', 'idle']);

/** What has come of an order, as the program says it that has carried it out. */
export interface Done {
  readonly order: number;
  readonly isDelivered: boolean;
}
/** Words for the agent there itself. `isAnyway` when they answer the person: then it hears them also after it was stopped. */
interface Words {
  readonly text: string;
  readonly isAnyway?: true;
}
/** What a program is to do now. Nothing, when it has waited long enough: then it asks again. */
export type Given = { readonly order: number; readonly send: { readonly to: string; readonly text: string } } | { readonly order: number; readonly submit: Words } | Readonly<Record<string, never>>;
/** The program of an agent, as it comes to the door. */
export interface Asking {
  /** The conversation it has begun with. By that it is told from others that the agent has started: they have the same key. */
  readonly first: string;
  /** What it calls its conversation now. */
  readonly session: string;
  /** What came of the last order; null when there was none. */
  readonly done: Done | null;
}

interface World {
  readonly desk: () => Desk;
  readonly learn: (terminal: Address, news: News) => void;
  /** Something is sent to this one that nobody types. The turn it begins is not one of the person, and what it does now is looked at soon. */
  readonly called: (terminal: Address) => void;
  readonly journal: (line: string) => void;
}

type Timer = ReturnType<typeof setTimeout>;
/** The program of one agent, as long as it asks. */
interface Line {
  /** Null while it goes from one conversation to another. */
  session: string | null;
  /** It waits for an order. */
  answer: ((given: Given | null) => void) | null;
  timer: Timer | undefined;
}

/** Something on its way to an agent. One after the other for each. */
interface OnItsWay {
  readonly number: number;
  readonly order: Order;
  /** It was at rest when that was sent, since then. So a turn has to begin with it. */
  readonly restedSince: number | null;
  timer: Timer;
  /** Its program has let it in. */
  hasCome: boolean;
}

/** Its agent could not hear what has come, so often in a row. As long as there is a timer nothing more goes there by itself. */
interface Missed {
  readonly times: number;
  readonly timer: Timer | undefined;
}

function newsOf({ order, restedSince }: OnItsWay): News {
  const when = restedSince === null ? { isInItsTurn: true as const } : {};
  return order.kind === 'send' ? { kind: 'brought', message: order.message, ...when } : { kind: 'told', what: order.what, isSent: true, ...when };
}
/** It hears that in the turn that is under way, has begun one since, or asks the person whether it may hear that. */
const hasMoved = ({ state, since }: Terminal, { restedSince }: OnItsWay): boolean => restedSince === null || !AT_REST.has(state.kind) || since !== restedSince;

/**
 * Lets the programs of the agents bring what one agent has for another, and what Gripterm has
 * to say. Each of them asks for the next order and is held until there is one. Whether it has
 * come says the program of the one it is for: only that one knows whether its agent can hear
 * something just now. What they fail with is typed into the line of the agent, like for
 * everybody else: nothing gets lost, and now and then something may be heard twice.
 */
export class Carriers {
  private readonly _world: World;
  /** The program that was the first to ask in each terminal since its start, as long as it asks. No other one is given anything. */
  private readonly _owners = new Map<string, string>();
  private readonly _lines = new Map<string, Line>();
  /** By the terminal they are for. */
  private readonly _under = new Map<string, OnItsWay>();
  private readonly _missed = new Map<string, Missed>();
  /** Those that were brought something and have begun no turn yet that anybody has seen. */
  private readonly _begins = new Map<string, Timer>();
  /** Those whose program was started a moment ago. */
  private readonly _comes = new Map<string, Timer>();
  private _number = 0;
  private _isOver = false;

  constructor(world: World) {
    this._world = world;
  }

  /** Another program is started there now. */
  public starts(terminal: Address): void {
    const key = keyOf(terminal);
    const line = this._lines.get(key);
    line?.answer?.(null);
    clearTimeout(line?.timer);
    this._lines.delete(key);
    this._owners.delete(key);
    this._hasHeard(key);
    clearTimeout(this._comes.get(key));
    this._comes.set(key, setTimeout(() => { this._world.journal(`terminal ${terminal.number}: messages are typed`); }, COMES_WITHIN_MS));
  }

  /** The program of the agent there asks what it is to do, and says what has come of the last order. Null when somebody else does that there. */
  public async asks(terminal: Address, { first, session, done }: Asking, gone: AbortSignal): Promise<Given | null> {
    const key = keyOf(terminal);
    if ((this._owners.get(key) ?? first) !== first) return null;
    this._owners.set(key, first);
    clearTimeout(this._comes.get(key));
    const line = this._lineOf(terminal, session);
    line.answer?.(null);
    clearTimeout(line.timer);
    line.session = session;
    if (done?.isDelivered === false) this._hasFailed(terminal, done.order);
    return await new Promise((resolve) => {
      const answer = (given: Given | null): void => {
        if (line.answer !== answer) return;
        clearTimeout(line.timer);
        line.answer = null;
        // Until it has brought something to another one it does not ask again.
        line.timer = setTimeout(() => { this._loses(terminal); }, given !== null && 'send' in given ? BRINGS_WITHIN_MS : ASKS_AGAIN_WITHIN_MS);
        resolve(given);
      };
      line.answer = answer;
      line.timer = setTimeout(() => { answer({}); }, HOLDS_FOR_MS);
      gone.addEventListener('abort', () => { answer({}); });
      this._world.learn(terminal, { kind: 'reached', isSo: true });
      this.look();
    });
  }

  /** What has come of words of Gripterm itself, as soon as that is known: its agent has heard them, or they were thrown away. */
  public tells(by: Address, { order, isDelivered }: Done): void {
    const way = this._under.get(keyOf(by));
    if (!isDelivered) this._hasFailed(by, order);
    else if (way?.number === order) this._arrives(by, way);
  }

  /** The agent there has done with all tools of a reply. So there is a next step of its turn, and with that it hears what comes now. Answers what that is; null when there is nothing. */
  public hears(terminal: Address, first: string): 'message' | 'words' | null {
    const key = keyOf(terminal);
    const to = find(this._world.desk(), terminal);
    if (to === undefined || this._owners.get(key) !== first || this._under.has(key)) return null;
    this._send(to, true);
    const way = this._under.get(key);
    return way === undefined ? null : { send: 'message' as const, submit: 'words' as const }[way.order.kind];
  }

  /** Its program has let this in: its agent hears it with the next step, or begins a turn with it. Now and then none begins, and nobody says so. */
  public comes(to: Address, order: number): void {
    const [way, terminal] = [this._under.get(keyOf(to)), find(this._world.desk(), to)];
    if (way?.number !== order || terminal === undefined) return;
    way.hasCome = true;
    clearTimeout(way.timer);
    if (hasMoved(terminal, way)) { this._arrives(to, way); return; }
    // Its program may ask the person whether it may hear that, and nothing but a look tells so.
    this._world.called(to);
    way.timer = setTimeout(() => { this._fails(to); }, BEGINS_WITHIN_MS);
  }

  /** Its program has kept it out, for it would have begun a turn over the last words of its agent, or after a stop of the person. So it waits. */
  public misses(to: Address, order: number): void {
    const key = keyOf(to);
    if (this._under.get(key)?.number !== order) return;
    this._forget(to);
    const times = (this._missed.get(key)?.times ?? 0) + 1;
    this._hasHeard(key);
    if (times === MOST_MISSED) { this._isTyped(to); return; }
    this._missed.set(key, { times, timer: setTimeout(() => { this._missed.set(key, { times, timer: undefined }); this.look(); }, KNOWS_WITHIN_MS) });
  }

  /** The conversation there is over, and the next one has another number in a moment. */
  public leaves(terminal: Address, first: string): void {
    const line = this._lines.get(keyOf(terminal));
    if (line === undefined || this._owners.get(keyOf(terminal)) !== first) return;
    line.session = null;
    setTimeout(() => { line.answer?.({}); }, CHANGES_WITHIN_MS);
  }

  /** The desk is another one now. What is learnt here changes it once more, so each is looked up anew. Whoever is at work hears nothing before its program has said that it can. */
  public look(): void {
    for (const { address } of this._world.desk().terminals) {
      const terminal = find(this._world.desk(), address);
      if (terminal !== undefined && !this._isOver) this._lookAt(terminal, this._under.get(keyOf(address)));
    }
  }

  public stop(): void {
    this._isOver = true;
    for (const line of this._lines.values()) { line.answer?.({}); clearTimeout(line.timer); }
    for (const { timer } of [...this._under.values(), ...this._missed.values()]) clearTimeout(timer);
    for (const timer of [...this._begins.values(), ...this._comes.values()]) clearTimeout(timer);
  }

  private _lookAt(terminal: Terminal, way: OnItsWay | undefined): void {
    const { address, state } = terminal;
    if (state.kind === 'stopped') this._forget(address);
    else if (way?.hasCome === true && hasMoved(terminal, way)) this._arrives(address, way);
    else if (way === undefined && this._missed.get(keyOf(address))?.timer === undefined) this._send(terminal);
  }

  private _lineOf(terminal: Address, session: string): Line {
    const known = this._lines.get(keyOf(terminal));
    if (known !== undefined) return known;
    this._world.journal(`terminal ${terminal.number}: its own program brings messages`);
    const line: Line = { session, answer: null, timer: undefined };
    this._lines.set(keyOf(terminal), line);
    return line;
  }

  private _send(to: Terminal, hasAStep = false): void {
    const next = this._nextFor(to, hasAStep);
    if (next === null) return;
    const { order, given, answer } = next;
    this._under.set(keyOf(to.address), { number: this._number, order, restedSince: hasAStep ? null : to.since, hasCome: false, timer: setTimeout(() => { this._fails(to.address); }, BRINGS_WITHIN_MS) });
    if (!hasAStep) this._world.called(to.address);
    answer(given);
  }

  /** What goes there next, and who is waiting to hear of it; null when there is nothing, or nobody who could do that just now. */
  private _nextFor(to: Terminal, hasAStep: boolean): { readonly order: Order; readonly given: Given; readonly answer: NonNullable<Line['answer']> } | null {
    const order = orderFor(this._world.desk(), to, hasAStep);
    const answer = order === null ? undefined : this._lines.get(keyOf(order.by))?.answer;
    if (order === null || !answer) return null;
    const given = this._asGiven(order, to);
    return given === null ? null : { order, given, answer };
  }

  /** Null when nobody knows just now how to find the other one. */
  private _asGiven(order: Order, to: Terminal): Given | null {
    const session = this._lines.get(keyOf(to.address))?.session ?? null;
    if (session === null) return null;
    this._number += 1;
    const number = this._number;
    if (order.kind === 'submit') return { order: number, submit: { text: phraseFor(order.what), ...(order.what.mayGo === true ? { isAnyway: true } : {}) } };
    const from = find(this._world.desk(), order.by);
    return { order: number, send: { to: session, text: wordsOf(order.message, { number, isFromTheOpener: from !== undefined && hasOpened(from, to) }) } };
  }

  private _arrives(to: Address, way: OnItsWay): void {
    this._forget(to);
    this._hasHeard(keyOf(to));
    this._world.learn(to, newsOf(way));
    clearTimeout(this._begins.get(keyOf(to)));
    this._waitsForATurn(to, BEGINS_WITHIN_MS);
  }

  /** Whoever asks the person whether it may hear that has begun nothing, and has not come to an end either. */
  private _waitsForATurn(to: Address, ms: number): void {
    this._begins.set(keyOf(to), setTimeout(() => {
      if (find(this._world.desk(), to)?.state.kind === 'waiting') this._waitsForATurn(to, ASKS_AGAIN_WITHIN_MS);
      else this._world.learn(to, { kind: 'no-turn' });
    }, ms));
  }

  /** This program could not do what it was to do with this order. */
  private _hasFailed(by: Address, order: number): void {
    const way = [...this._under].find(([, one]) => one.number === order && keyOf(one.order.by) === keyOf(by));
    const to = this._world.desk().terminals.find(({ address }) => keyOf(address) === way?.[0]);
    if (to !== undefined) this._fails(to.address);
  }

  /** It did not come through. Nobody types anything into a terminal that was closed meanwhile. */
  private _fails(to: Address): void {
    this._forget(to);
    if (find(this._world.desk(), to) !== undefined) this._isTyped(to);
  }

  private _isTyped(to: Address): void {
    this._world.journal(`terminal ${to.number}: what there was for it did not come through, so it is typed`);
    this._world.learn(to, { kind: 'not-brought' });
  }

  private _forget(to: Address): void {
    clearTimeout(this._under.get(keyOf(to))?.timer);
    this._under.delete(keyOf(to));
  }

  private _hasHeard(key: string): void {
    clearTimeout(this._missed.get(key)?.timer);
    this._missed.delete(key);
  }

  /** Its program does not ask any more, and the next one may. What it was to bring has not come, as far as anybody knows. Somebody who was closed a moment ago may come back, and has to know that too. */
  private _loses(terminal: Address): void {
    const key = keyOf(terminal);
    this._lines.delete(key);
    this._owners.delete(key);
    const lost = new Set([...this._under].flatMap(([to, { order }]) => (keyOf(order.by) === key ? [to] : [])));
    for (const { address } of this._world.desk().terminals) if (lost.has(keyOf(address))) this._fails(address);
    const desk = this._world.desk();
    if ((find(desk, terminal) ?? findLeaving(desk, terminal)?.terminal)?.isReached !== true) return;
    this._world.journal(`terminal ${terminal.number}: messages are typed now`);
    this._world.learn(terminal, { kind: 'reached', isSo: false });
  }
}
