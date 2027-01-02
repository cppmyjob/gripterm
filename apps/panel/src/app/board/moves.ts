import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { type Address, type Deed, type Spot, inTheMiddle, isSameName } from '@gripterm/core';
import type { LaneView, TerminalView } from '@gripterm/protocol';
import { type Answer, Desk } from '../desk/desk';
import { Board } from './board';
import { type Card, type Move, isAt, isOnlyClosed, nameOf } from './cards';
import { OTHER } from './columns';

/** Long enough to see that it was the wrong one. */
const SHOWN_FOR_MS = 10_000;

/** What the person has done a moment ago, or why it was not done. */
interface Note {
  readonly words: string;
  readonly canUndo: boolean;
  readonly at: number;
}

/** Where a card is put, before which other one, and into whose column. */
export type Where = Omit<Move, 'number'>;

/** The person is to write whom or what this card waits for, as it was before that. With a place it goes there when they have. */
export interface Unnamed {
  readonly card: Card;
  readonly where: Where | null;
}

/** What a person does with the cards of the board. Each is one step that they can take back. */
@Injectable()
export class Moves {
  public readonly note = computed(() => { const note = this._note(); return note !== null && this._desk.clock().now - note.at < SHOWN_FOR_MS ? note : null; });
  /** In a terminal the key takes back what has happened the last, a step with a card or the closing of a terminal, and only what somebody can read there. This tells that it is the step. */
  public readonly isLast = computed(() => { const [note, closed] = [this.note(), this._desk.returning().at(-1)]; return note?.canUndo === true && (closed === undefined || note.at > this._desk.closedAt(closed)); });
  /** The terminal of this card is in the middle of something, and the person is asked whether it shall really be closed. */
  public readonly asking = signal<number | null>(null);
  public readonly naming = signal<Unnamed | null>(null);
  /** A closed terminal goes on in this one, and nobody has led the person there yet. */
  public readonly opened = signal<Address | null>(null);

  private readonly _desk = inject(Desk);
  private readonly _board = inject(Board);
  private readonly _note = signal<Note | null>(null);
  /** The last command of which it was said here. */
  private _followed = -1;

  constructor() {
    effect(() => {
      const followed = this._board.followed();
      if (followed === null || followed.id === this._followed) return;
      const { id, number, at, command, agoMs } = followed;
      this._followed = id;
      const name = untracked(this._desk.terminals).find(({ address }) => address.number === number)?.name ?? '';
      const stage = untracked(() => this._board.stageOf({ at }))?.name ?? at.stage;
      this._note.set({ words: `${name} is at \u201C${stage}\u201D: you have told its agent ${command}`, canUndo: true, at: Date.now() - agoMs });
    });
  }

  /** Among the others it goes before that one, to the end with null, or stays as it is when nothing is said. Nobody knows yet what something else is that it waits for: that is asked first, and it stands there meanwhile. */
  public async put(card: Card, where: Where): Promise<void> {
    this.forget();
    if (where.who === OTHER) {
      this._board.move.set({ number: card.number, ...where });
      this.naming.set({ card, where });
    } else await this._put(card, where);
  }

  /** One that stands below another is at this stage. Its line goes there, and the card stays. */
  public async putPart({ address, name }: TerminalView, at: Spot): Promise<void> {
    await this.does({ kind: 'place', terminal: address, at }, () => `${name} is at \u201C${this._board.stageOf({ at })?.name ?? at.stage}\u201D`);
  }

  /** It is asked whom or what this one waits for. It stays where it is. */
  public askWhat(card: Card): void {
    this.forget();
    this.naming.set({ card, where: null });
  }

  /** The person waits for this one there from now on, or not any more. */
  public async waitFor(card: Card, who: string, isOver: boolean): Promise<boolean> {
    const isDone = await this.does({ kind: 'wait-for', terminal: card.address, who, isOver }, () => `${nameOf(card)} ${isOver ? `does not wait for ${who} any more` : `waits for ${this._called(card, who)}`}`);
    // It may stand in another column now. Whoever writes what one waits for is left alone.
    if (this.naming() === null) this._board.wantsKeys.set(card.number);
    return isDone;
  }

  /** They have written it. What the program does not take they can mend. */
  public async nameIt(asked: Unnamed, words: string): Promise<void> {
    const { card, where } = asked;
    const isDone = where === null ? await this.waitFor(card, words, false) : await this._put(card, { ...where, who: words });
    // They may have gone on with something else meanwhile.
    if (this.naming() !== asked) return;
    if (!isDone && where !== null) this._board.move.set({ number: card.number, ...where });
    if (!isDone) return;
    this.naming.set(null);
    this._board.wantsKeys.set(card.number);
  }

  /** Without an answer nothing is noted, and the card is where it was. */
  public leaveUnnamed(): void {
    const naming = this.naming();
    if (naming === null) return;
    this.forget();
    this._board.wantsKeys.set(naming.card.number);
  }

  /** About something that is no step and cannot be taken back. */
  public say(words: string): void {
    this._note.set({ words, canUndo: false, at: Date.now() });
  }

  /** The person goes on with another move, so what they were to write is not waited for any more. */
  public forget(): void {
    if ((this.naming()?.where ?? null) !== null) this._board.move.set(null);
    this.naming.set(null);
  }

  /** The conversation of a closed terminal goes on, or a fresh one begins in its place. What was for later begins. */
  public async goOn({ address }: Card, fresh: boolean): Promise<void> {
    await this._opens({ kind: 'go-on', terminal: address, fresh });
  }

  /** The work of a closed terminal is done. */
  public async finish(card: Card): Promise<void> {
    await this.does({ kind: 'is-done', terminal: card.address }, () => `${nameOf(card)} is done`);
  }

  /** It is not done after all. */
  public async openAgain(terminal: Address): Promise<void> {
    await this._opens({ kind: 'open-again', terminal });
  }

  public async dropDone({ address, name }: { readonly address: Address; readonly name: string }): Promise<void> {
    await this.does({ kind: 'drop-done', terminal: address }, () => `${name} is out of the list`);
  }

  /** Its agent goes on to the stage it has asked for, or not yet. Tells whether that is done. */
  public async letOn(card: Card, allowed: boolean): Promise<boolean> {
    this.forget();
    const [here, next] = [this._board.stageOf(card), this._board.nextOf(card)];
    return await this.does({ kind: 'let-on', terminal: card.address, stage: card.wish?.stage ?? '', allowed }, () => `${nameOf(card)} ${allowed ? `may go on to \u201C${next?.name ?? ''}\u201D` : `stays at \u201C${here?.name ?? ''}\u201D`}`);
  }

  /** Its agent has moved it, and the person wants it where it was. */
  public async putBack(card: Card): Promise<void> {
    await this.does({ kind: 'put-back', terminal: card.address }, () => `${nameOf(card)} is where it was`);
    this._board.wantsKeys.set(card.number);
  }

  /** Something else has come of what they have done, or nothing. */
  public tell(words: string, canUndo: boolean): void {
    this._note.set({ words, canUndo, at: Date.now() });
  }

  /** They have closed a terminal beside the board. That is the last step now, and the button of the note would take it back. */
  public forgetStep(): void {
    this._note.set(null);
  }

  public async undo(): Promise<void> {
    await this.does({ kind: 'undo' }, () => null);
  }

  /** Nothing is lost with one that is free. Whatever the others are in the middle of is asked about first. */
  public close(card: Card): void {
    if (card.terminal === null) return;
    if (inTheMiddle(card.terminal.state)) this.asking.set(card.number);
    else void this.end(card, card.terminal);
  }

  /** It may have become free while they were asked. */
  public async end({ number }: Card, { name, state, address }: TerminalView): Promise<void> {
    this.asking.set(null);
    await this.does({ kind: inTheMiddle(state) ? 'close' : 'let-go', terminal: address }, () => `${name} is closed${this._board.find(number) === null ? '' : '. Its card stays'}`);
  }

  public async takeOff(card: Card): Promise<void> {
    await this.does({ kind: 'take-off', terminal: card.address }, () => `${nameOf(card)} is off the board`);
  }

  /** Null is as wide as usual. */
  public async pull(lane: LaneView, widths: Readonly<Record<string, number | null>>): Promise<void> {
    await this.does({ kind: 'change-workflow', workflow: lane.id, change: { what: 'widths', widths } }, () => null);
  }

  /** `words` are asked for when it is done and the board has changed. Tells whether it is. */
  public async does(deed: Deed, words: () => string | null): Promise<boolean> {
    const { refused, isStep = false } = await this._asks(deed);
    const said = refused ?? words();
    // When nothing has changed the last step is another one, and nobody means that.
    this._note.set(said === null ? null : { words: said, canUndo: refused === null && isStep, at: Date.now() });
    return refused === null;
  }

  /** Tells why it cannot be done, for whoever says that where it belongs. */
  public async tries(deed: Deed): Promise<string | null> {
    return (await this._asks(deed)).refused;
  }

  private async _asks(deed: Deed): Promise<Answer> {
    this._note.set(null);
    this._board.rests();
    const answer = await this._desk.ask(deed);
    // What has come of it stands there now, although the mouse is on its way again.
    this._board.rests();
    return answer;
  }

  /** A conversation that is there goes on in a terminal. */
  private async _opens(deed: Deed): Promise<void> {
    this._note.set(null);
    const { refused, opened } = await this._desk.ask(deed);
    if (refused !== null) this._note.set({ words: refused, canUndo: false, at: Date.now() });
    // Its card has gone by now, so that cannot lead there.
    this.opened.set(opened);
  }

  /** The card is there at once. Tells whether it stays there. */
  private async _put(card: Card, where: Where): Promise<boolean> {
    const { address: { machine }, number } = card;
    const { at, before, who } = where;
    const move = { number, ...where };
    // A closed one goes into no workflow only by leaving the board, and the program says so.
    if (at !== null || !isOnlyClosed(card)) this._board.move.set(move);
    const isDone = await this.does({ kind: 'place', terminal: card.address, at, ...(before === undefined ? {} : { before: before === null ? null : { machine, number: before } }), ...(who === undefined ? {} : { who }) }, () => {
      const said = this._whatHappens(card, where);
      return said === '' ? null : `${nameOf(card)} ${said}`;
    });
    // They may have moved the next one by now.
    this._board.move.update((now) => (now === move ? null : now));
    return isDone;
  }

  /** Empty when it is where it was. */
  private _whatHappens(card: Card, { at, who }: Where): string {
    const isThere = at === null ? card.at === null : isAt(card, at.workflow, at.stage);
    return [isThere ? '' : this._whereItIs(at), this._whoseTurn(card, who)].filter((words) => words !== '').join(', and ');
  }

  private _whereItIs(at: Spot | null): string {
    return at === null ? 'is in no workflow' : `is at \u201C${this._stages(at).find(({ id }) => id === at.stage)?.name ?? at.stage}\u201D`;
  }

  private _whoseTurn(card: Card, who: string | null | undefined): string {
    const [first] = card.awaits;
    if (who === undefined || (who === null && first === undefined)) return '';
    if (who === null) return 'is with you again';
    return first !== undefined && isSameName(first.who, who) ? '' : `waits for ${this._called(card, who)}`;
  }

  /** Somebody who takes part may be written with other large letters. */
  private _called({ number }: Card, who: string): string {
    return this._board.find(number)?.awaits.find((one) => isSameName(one.who, who))?.who ?? who;
  }

  private _stages(at: Spot): NonNullable<LaneView['workflow']>['stages'] {
    return this._board.lanes().find(({ id }) => id === at.workflow)?.workflow?.stages ?? [];
  }
}
