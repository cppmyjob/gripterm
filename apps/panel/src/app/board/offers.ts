import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { type Deed, saidOf } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { Replies } from '../terminals/replies';
import { type Waiting, inOneLine } from '../terminals/waits';
import { Board } from './board';
import { type Card, nameOf } from './cards';

/** The slowest agent has shown after 1.2 s that it works on what was sent. */
const TAKEN_UP_WITHIN_MS = 6000;

const notKnown = (command: string): string => `Its agent knows no command ${command}. Change the words, or add the command there.`;

/** What has come of words that were sent. */
interface Sent {
  /** Null as long as they are on their way. */
  readonly at: number | null;
  readonly refused: string | null;
  /** Which words its agent had thrown away before. */
  readonly unknown: number | null;
  /** What had to come first for those that waited there. Left out when none did. */
  readonly first: Waiting['waitsFor'] | undefined;
}
/** Null as long as they may still be taken up. */
const whyNotTaken = ({ at, refused }: Sent, now: number): string | null => refused ?? (at !== null && now - at > TAKEN_UP_WITHIN_MS ? 'Its agent has not begun to work on that. Have a look at its terminal.' : null);

/** A card that is not to go on yet. Once its agent has come to rest, whatever it does next is an answer to what was missing. */
interface Held {
  readonly key: string;
  /** What its agent had asked for. Another wish is a new one. */
  readonly wish: Card['wish'];
  readonly hasRested: boolean;
}

/** Words that have waited for an agent and that the person has taken back. They stay in the card until they are sent or put away, also when its agent takes it to another stage. */
interface Back extends Pick<Waiting, 'of' | 'words'> {
  readonly key: string;
}

/** Another one in the same place, or none. */
const withOne = <Key, One>(all: ReadonlyMap<Key, One>, key: Key, one?: One): ReadonlyMap<Key, One> => new Map([...[...all].filter(([other]) => other !== key), ...(one === undefined ? [] : [[key, one] as const])]);
const keyOf = ({ number, at }: Card): string => `${number} ${at?.workflow}/${at?.stage}`;
const waitingOn = ({ terminal }: Card): Waiting | undefined => terminal?.toSend;

/** The words for the agent of a card: those of the stage where it has come, what is still to be done there, and those that wait until it can hear them; and what has come of them. Nothing goes before the person presses. */
@Injectable()
export class Offers {
  /** The person has taken words back, and has neither sent them nor put them away. */
  public readonly isBegun = computed(() => this._back().size > 0);

  private readonly _board = inject(Board);
  private readonly _desk = inject(Desk);
  private readonly _replies = inject(Replies);
  /** By the card and its stage: at the next one other words are offered. */
  private readonly _written = signal<ReadonlyMap<string, string>>(new Map());
  private readonly _sent = signal<ReadonlyMap<string, Sent>>(new Map());
  /** By the number of the card. */
  private readonly _back = signal<ReadonlyMap<number, Back>>(new Map());
  /** The card that is not to go on yet, and where it stands. The person can say what is still to be done. */
  private readonly _held = signal<Held | null>(null);
  private readonly _offered = computed(() => new Set(this._board.cards().filter((card) => this._hasWords(card)).map(keyOf)));
  /** Those whose words have waited until now. */
  private _waited: readonly string[] = [];

  constructor() {
    // What is not offered any more is forgotten: the next time it is offered anew.
    effect(() => {
      const offered = this._offered();
      untracked(() => { for (const one of [this._written, this._sent]) this._keep(one, offered); });
    });
    // Nobody has to ask any more what is missing when the card has gone on, when its agent asks anew, or when it has got to work again.
    effect(() => {
      const held = this._held();
      if (held !== null) this._held.set(this._heldNow(held));
    });
    effect(() => {
      const cards = this._board.cards();
      if (this._back().size > 0) this._back.update((all) => this._backNow(all, cards));
    });
    // Those that wait no more were sent only now, and from now on their agent has to begin with them.
    effect(() => {
      const waits = this._board.cards().filter((card) => waitingOn(card) !== undefined).map(keyOf);
      const gone = new Set(this._waited.filter((key) => !waits.includes(key)));
      this._waited = waits;
      if (gone.size > 0) this._sent.update((all) => new Map([...all].map(([key, sent]) => [key, gone.has(key) && sent.at !== null ? { ...sent, at: Date.now(), refused: null } : sent])));
    });
  }

  /** It is asked what is still to be done there. */
  public isHeld(card: Card): boolean {
    return card.terminal !== null && this._held()?.key === keyOf(card);
  }

  /** What stands there is, or was, the answer to that. */
  public isNotYet(card: Card): boolean {
    return this.isHeld(card) || (waitingOn(card) ?? this._back().get(card.number))?.of === 'not-yet';
  }

  public hold(card: Card): void {
    this._held.set({ key: keyOf(card), wish: card.wish, hasRested: false });
  }

  /** What its agent would hear, or is still to hear; null when nothing is offered there. */
  public wordsFor(card: Card): string | null {
    const theirs = waitingOn(card) ?? this._back().get(card.number);
    if (theirs !== undefined) return inOneLine(theirs);
    const offered = this.isHeld(card) ? '' : this._offeredIn(card);
    return offered === null ? null : this._written().get(keyOf(card)) ?? offered;
  }

  public isUnderWay(card: Card): boolean {
    return this._sent().get(keyOf(card))?.at === null || waitingOn(card)?.waitsFor === null;
  }

  /** Why they are still here although they were sent; null when they were not, or may still be taken up. */
  public whyStill(card: Card): string | null {
    const [sent, waiting, unknown] = [this._sent().get(keyOf(card)), waitingOn(card), card.terminal?.unknown];
    // That they could not go, or not be taken back, holds as long as nothing has changed there.
    if (waiting !== undefined) return sent?.first === waiting.waitsFor ? sent.refused : null;
    // What was sent since may be known.
    if (unknown !== undefined && unknown.at !== sent?.unknown) return notKnown(unknown.command);
    return sent === undefined ? null : whyNotTaken(sent, this._desk.clock().now);
  }

  public write(card: Card, words: string): void {
    const back = this._back().get(card.number);
    if (back === undefined) this._written.update((all) => withOne(all, keyOf(card), words));
    else this._back.update((all) => withOne(all, card.number, { ...back, words }));
  }

  /** At once, or as soon as its agent can hear them. */
  public async send(card: Card): Promise<void> {
    const [words, waits] = [this.wordsFor(card) ?? '', this._back().get(card.number)?.of ?? (this.isHeld(card) ? 'not-yet' : 'stage')];
    if (!await this._want(card, { kind: 'put', terminal: card.address, text: words.trim(), send: true, waits })) return;
    // As long as the stage offers something the same words stand there, until its agent takes them up.
    this._written.update((all) => withOne(all, keyOf(card), words));
    this._back.update((all) => withOne(all, card.number));
    // What a stage offers the program takes away. This nobody knows of but the window.
    this._held.update((held) => (held?.key === keyOf(card) ? null : held));
  }

  /** What waits there goes, whatever has kept it back. */
  public async sendNow(card: Card): Promise<void> {
    await this._want(card, { kind: 'send-words-now', terminal: card.address });
  }

  /** They are not sent, and stand in the card to be changed; or below the file they are about. */
  public async takeBack(card: Card, { words, of, remarks }: Waiting): Promise<void> {
    if (remarks === undefined) this._back.update((all) => withOne(all, card.number, { words, of, key: keyOf(card) }));
    const isBack = await this._want(card, { kind: 'take-words-back', terminal: card.address });
    if (isBack) this._sent.update((all) => withOne(all, keyOf(card)));
    else this._back.update((all) => withOne(all, card.number));
    if (isBack && remarks !== undefined) this._replies.giveBack(card.address, remarks);
  }

  public drop(card: Card): void {
    this._back.update((all) => withOne(all, card.number));
    if (this.isHeld(card)) this._held.set(null);
    else if (this._offeredIn(card) !== null) void this._desk.ask({ kind: 'drop-offer', terminal: card.address });
  }

  /** Tells whether the program has done it, and remembers why not. */
  private async _want(card: Card, deed: Deed): Promise<boolean> {
    const [key, before] = [keyOf(card), { unknown: card.terminal?.unknown?.at ?? null, first: waitingOn(card)?.waitsFor }];
    this._sent.update((all) => withOne(all, key, { at: null, refused: null, ...before }));
    const { refused } = await this._desk.ask(deed);
    this._sent.update((all) => withOne(all, key, { at: Date.now(), refused, ...before }));
    return refused === null;
  }

  private _hasWords(card: Card): boolean {
    return card.offers === true || card.terminal?.unknown !== undefined || waitingOn(card) !== undefined || this.isHeld(card) || this._back().has(card.number);
  }

  /** Before the person has written anything else. What its agent has thrown away is offered once more, and the words of the stage when that was too long for this line. */
  private _offeredIn(card: Card): string | null {
    const { terminal, offers = false } = card;
    if (terminal === null) return null;
    const say = saidOf(this._board.stageOf(card)?.say ?? '', nameOf(card));
    if (terminal.unknown !== undefined) return terminal.unknown.words ?? say;
    return offers && say !== '' ? say : null;
  }

  /** The very same when nothing has changed. */
  private _heldNow(held: Held): Held | null {
    const { terminal = null, wish } = this._board.cards().find((one) => keyOf(one) === held.key) ?? {};
    if (terminal === null || (wish !== undefined && wish !== held.wish)) return null;
    const isAtWork = terminal.state.kind === 'working';
    if (held.hasRested) return isAtWork ? null : held;
    return isAtWork ? held : { ...held, hasRested: true };
  }

  /** Those of a stage go when the person puts the card at another one, and all with their terminal. The very same when nothing has changed. */
  private _backNow(all: ReadonlyMap<number, Back>, cards: readonly Card[]): ReadonlyMap<number, Back> {
    const now = [...all].flatMap(([number, back]): readonly (readonly [number, Back])[] => {
      const card = cards.find((one) => one.number === number && one.terminal !== null);
      if (card === undefined || (back.of === 'stage' && back.key !== keyOf(card) && card.moved === undefined)) return [];
      return [[number, back.key === keyOf(card) ? back : { ...back, key: keyOf(card) }]];
    });
    return now.length === all.size && now.every(([number, back]) => all.get(number) === back) ? all : new Map(now);
  }

  private _keep(all: typeof this._written | typeof this._sent, offered: ReadonlySet<string>): void {
    if ([...all().keys()].some((key) => !offered.has(key))) (all as typeof this._written).update((known) => new Map([...known].filter(([key]) => offered.has(key))));
  }
}
