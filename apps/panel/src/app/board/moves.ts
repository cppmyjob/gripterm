import { Injectable, computed, inject, signal } from '@angular/core';
import { type Deed, type Spot, inTheMiddle } from '@gripterm/core';
import type { LaneView, TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { Board } from './board';
import { type Card, isAt, nameOf } from './cards';

/** Long enough to see that it was the wrong one. */
const SHOWN_FOR_MS = 10_000;

/** What the person has done a moment ago, or why it was not done. */
interface Note {
  readonly words: string;
  readonly canUndo: boolean;
  readonly at: number;
}

/** What a person does with the cards of the board. Each is one step that they can take back. */
@Injectable()
export class Moves {
  public readonly note = computed(() => { const note = this._note(); return note !== null && this._desk.clock().now - note.at < SHOWN_FOR_MS ? note : null; });
  /** The terminal of this card is in the middle of something, and the person is asked whether it shall really be closed. */
  public readonly asking = signal<number | null>(null);

  private readonly _desk = inject(Desk);
  private readonly _board = inject(Board);
  private readonly _note = signal<Note | null>(null);

  /** The card is there at once. Among the others it goes before that one, to the end with null, or stays as it is when nothing is said. */
  public async put(card: Card, at: Spot | null, before?: number | null): Promise<void> {
    const move = { number: card.number, at, before };
    const isThere = at === null ? card.at === null : isAt(card, at.workflow, at.stage);
    // A closed one goes into no workflow only by leaving the board, and the program says so.
    if (at !== null || card.closed === null) this._board.move.set(move);
    const { machine } = card.address;
    await this._do({ kind: 'place', terminal: card.address, at, ...(before === undefined ? {} : { before: before === null ? null : { machine, number: before } }) }, () => (isThere ? null : `${nameOf(card)} ${this._whereItIs(card, at)}`));
    // They may have moved the next one by now.
    this._board.move.update((now) => (now === move ? null : now));
  }

  public async undo(): Promise<void> {
    await this._do({ kind: 'undo' }, () => null);
  }

  /** Nothing is lost with one that is free. Whatever the others are in the middle of is asked about first. */
  public close(card: Card): void {
    if (card.terminal === null) return;
    if (inTheMiddle(card.terminal.state)) this.asking.set(card.number);
    else void this.end(card, card.terminal);
  }

  /** It may have become free while they were asked. */
  public async end({ number, at }: Card, { name, state, address }: TerminalView): Promise<void> {
    this.asking.set(null);
    await this._do({ kind: inTheMiddle(state) ? 'close' : 'let-go', terminal: address }, () => {
      if (this._board.find(number) !== null) return `${name} is closed. Its card stays`;
      return this._isLast(at) ? `${name} is done, and leaves the board` : `${name} is closed`;
    });
  }

  public async takeOff(card: Card): Promise<void> {
    await this._do({ kind: 'take-off', terminal: card.address }, () => `${nameOf(card)} is off the board`);
  }

  /** Null is as wide as usual. */
  public async pull(lane: LaneView, widths: Readonly<Record<string, number | null>>): Promise<void> {
    await this._do({ kind: 'change-workflow', workflow: lane.id, change: { what: 'widths', widths } }, () => null);
  }

  private _whereItIs({ closed }: Card, at: Spot | null): string {
    if (at === null) return 'is in no workflow';
    if (closed !== null && this._isLast(at)) return 'is done, and leaves the board';
    return `is at \u201C${this._stages(at).find(({ id }) => id === at.stage)?.name ?? at.stage}\u201D`;
  }

  private _stages(at: Spot): NonNullable<LaneView['workflow']>['stages'] {
    return this._board.lanes().find(({ id }) => id === at.workflow)?.workflow?.stages ?? [];
  }

  private _isLast(at: Spot | null): boolean {
    return at !== null && this._stages(at).at(-1)?.id === at.stage;
  }

  /** `words` are asked for when it is done and the board has changed. */
  private async _do(deed: Deed, words: () => string | null): Promise<void> {
    this._note.set(null);
    this._board.rests();
    const { refused } = await this._desk.ask(deed);
    // What has come of it stands there now, although the mouse is on its way again.
    this._board.rests();
    const said = refused ?? words();
    this._note.set(said === null ? null : { words: said, canUndo: refused === null, at: Date.now() });
  }
}
