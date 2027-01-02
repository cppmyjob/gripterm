import { Injectable, computed, inject, signal } from '@angular/core';
import { type Address, sameAddress } from '@gripterm/core';
import { Board } from '../board/board';
import { Desk } from '../desk/desk';
import { Remarks } from '../files/remarks/remarks';
import { Sheets } from '../files/sheets';
import { Sizes } from '../settings/sizes';
import { Attention } from './attention';

/** Writing another name or a note, starting a new terminal, or being asked whether one shall really be closed. */
type What = 'close' | 'name' | 'new' | 'note';

/** Something the person has begun, and with which terminal. */
interface Begun {
  readonly kind: What;
  readonly terminal: Address | undefined;
}

const same = (one: Address | undefined, other: Address | undefined): boolean => one !== undefined && other !== undefined && sameAddress(one, other);

/** What the person is doing instead of talking to the agent in front, and what lies over its terminal meanwhile. */
@Injectable()
export class Doing {
  /** It is over when another terminal comes to the front: a question about one must not be answered for another. */
  public readonly now = computed(() => {
    const begun = this._begun();
    return begun?.kind === 'new' || same(begun?.terminal, this._desk.chosen()?.address) ? begun?.kind ?? null : null;
  });
  /** The field where they have begun to write something about the terminal in front. */
  public readonly writing = computed(() => { const now = this.now(); return now === 'name' || now === 'note' ? now : null; });
  /** The terminal it was begun with, also when another one is in front by now. */
  public readonly about = computed(() => this._begun()?.terminal);
  public readonly creating = computed(() => this._desk.letter() !== null && (this.now() === 'new' || this._desk.terminals().length === 0));
  /** The settings are open. They lie over whatever the person is doing, and that stays as it is. */
  public readonly adjusting = signal(false);
  /** The file lies over the terminal, unless the person is doing something there. */
  public readonly wide = computed(() => this._sheets.wide() && this.now() === null && !this.creating());
  /** And the person can write to the agent below it. Beside the terminal they can when something is noted in the file. */
  public readonly writesBelow = computed(() => this.wide() || (this._remarks.here().length > 0 && this._sizes.areFilesOpen() && !this.onBoard()));
  /** The board lies over everything, unless they write a new terminal. */
  public readonly onBoard = computed(() => this._board.isWanted() && this.now() !== 'new');
  /** Neither the mouse nor the keyboard gets into the terminal. */
  public readonly covered = computed(() => this.creating() || this.now() === 'close' || this.adjusting() || this.wide() || this.onBoard());
  /** Every key is for the agent. */
  public readonly talking = computed(() => this.now() === null && !this.adjusting() && !this._attention.amongFiles() && !this.wide() && !this.onBoard());

  private readonly _desk = inject(Desk);
  private readonly _sheets = inject(Sheets);
  private readonly _attention = inject(Attention);
  private readonly _remarks = inject(Remarks);
  private readonly _sizes = inject(Sizes);
  private readonly _board = inject(Board);
  private readonly _begun = signal<Begun | null>(null);

  /** Null when they go on with the terminal in front. */
  public begin(kind: What | null): void {
    this.adjusting.set(false);
    this._attention.toTheTerminal();
    this._begun.set(kind === null ? null : { kind, terminal: this._desk.chosen()?.address });
  }

  /** It is over by itself, maybe while the person is at the settings. Those stay. */
  public finish(): void {
    this._begun.set(null);
  }
}
