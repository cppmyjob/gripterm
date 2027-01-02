import { Injectable, computed, inject } from '@angular/core';
import { lastPart } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { Remarks } from '../files/remarks/remarks';
import { Doing } from '../look/doing';
import { Sizes } from '../settings/sizes';
import { Draft } from './draft';
import { Replies } from './replies';

/** A message somebody has begun to write, and nobody sees it now. */
export interface Unsent {
  /** Null for one that is not there yet: its form is, or what is noted in a file. */
  readonly terminal: TerminalView | null;
  /** Not in the line of the agent itself, but in the one below a file. */
  readonly isBeside: boolean;
  /** That file, when it is only noted there. */
  readonly file?: string;
}

/** All messages that nobody sees and that were not sent. The window says above how many there are. */
@Injectable()
export class UnsentOnes {
  /** A line of an agent is seen in its terminal, when that is in front and nothing covers it; the words below a file as long as that has the whole width. */
  public readonly all = computed<readonly Unsent[]>(() => {
    const isHidden = (terminal: TerminalView, covers: boolean): boolean => terminal !== this._desk.chosen() || covers;
    // One that only starts takes its first words in a moment. What an agent is still to hear of others stands in the list: the person has not written it.
    const holds = ({ begun, state }: TerminalView): boolean => begun && state.kind !== 'starting';
    const lines = this._desk.terminals().filter((terminal) => holds(terminal) && isHidden(terminal, this._doing.covered()));
    const below = this._replies.begun().filter((terminal) => isHidden(terminal, !this._doing.writesBelow()));
    const form = this._draft.isBegun() && !this._doing.creating() ? [{ terminal: null, isBeside: false }] : [];
    const noted = this._remarks.unsent().filter((file) => !this._isSeen(file)).map((file) => ({ terminal: null, isBeside: true, file }));
    return [...form, ...lines.map((terminal) => ({ terminal, isBeside: false })), ...below.map((terminal) => ({ terminal, isBeside: true })), ...noted];
  });
  /** Whose they are. */
  public readonly names = computed(() => this.all().map(({ terminal, file }) => terminal?.name ?? (file === undefined ? 'New terminal' : lastPart(file))).join(', '));

  private readonly _desk = inject(Desk);
  private readonly _doing = inject(Doing);
  private readonly _draft = inject(Draft);
  private readonly _replies = inject(Replies);
  private readonly _remarks = inject(Remarks);
  private readonly _sizes = inject(Sizes);

  /** It is in front, and nothing lies over it. */
  private _isSeen(file: string): boolean {
    return this._remarks.path() === file && this._sizes.areFilesOpen() && !this._doing.onBoard();
  }
}
