import { Injectable, effect, inject } from '@angular/core';
import { type Address, type Round, goRound, keyOf } from '@gripterm/core';
import { Board } from '../board/board';
import { Desk } from '../desk/desk';
import { Sheets } from '../files/sheets';
import { Attention } from '../look/attention';
import { Doing } from '../look/doing';
import { Notice } from '../look/notice';
import { Sizes } from '../settings/sizes';

/** Whoever writes so many messages to one agent stays there. The first may be only the answer they were called for. */
const STAYS_AFTER = 2;

/** Leads the person from one agent that calls them to the next, and back to where they were. */
@Injectable()
export class Rounds {
  private readonly _board = inject(Board);
  private readonly _desk = inject(Desk);
  private readonly _doing = inject(Doing);
  private readonly _sheets = inject(Sheets);
  private readonly _attention = inject(Attention);
  private readonly _notice = inject(Notice);
  private readonly _sizes = inject(Sizes);
  private _round: Round | null = null;
  /** The keyboard was in a file when the round began. */
  private _wasInAFile = false;
  /** Which choice of a terminal the last step was. After another one the person has gone somewhere by themselves. */
  private _choice = 0;

  constructor() {
    effect(() => { if (this._doing.creating()) this._round = null; });
  }

  public next(): void {
    const terminal = this._desk.chosen()?.address;
    if (terminal !== undefined) this._step(terminal);
  }

  private _step(terminal: Address): void {
    if (this._choice !== this._desk.choices() || this._desk.sent >= STAYS_AFTER) this._round = null;
    // It may ask one thing after the other while it waits, and then only its words tell the two apart.
    const callers = this._desk.terminals().map((one) => ({ ...one, call: one.call === null ? null : `${one.call} ${this._desk.words().get(keyOf(one.address)) ?? ''}` }));
    const step = goRound(callers, { terminal, isUnderFile: this._sheets.wide(), isOnBoard: this._doing.onBoard(), isInSight: !this._doing.covered() }, this._round);
    if (step.kind === 'led') { this._go(step); return; }
    this._round = null;
    this._notice.words.set(step.asksHere ? 'Nobody else waits for you.' : 'Nobody waits for you.');
  }

  private _go({ to, round }: Extract<ReturnType<typeof goRound>, { kind: 'led' }>): void {
    if (round.from !== this._round?.from) this._wasInAFile = this._attention.amongFiles();
    this._doing.begin(null);
    this._desk.choose(to.terminal);
    if (to.isOnBoard === true) this._board.open();
    else this._board.leave();
    this._sheets.widen(to.isUnderFile);
    if (round.last === 'back' && this._wasInAFile && this._sheets.front() !== null && this._sizes.areFilesOpen()) this._attention.toTheFile();
    this._round = round;
    this._choice = this._desk.choices();
  }
}
