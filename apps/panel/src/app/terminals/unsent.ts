import { Injectable, computed, inject } from '@angular/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { Doing } from '../look/doing';
import { Draft } from './draft';
import { Replies } from './replies';

/** A message somebody has begun to write, and nobody sees it now. */
export interface Unsent {
  /** Null for one that is not there yet: its form is. */
  readonly terminal: TerminalView | null;
  /** Not in the line of the agent itself, but in the one below a file. */
  readonly isBeside: boolean;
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
    const below = this._replies.begun().filter((terminal) => isHidden(terminal, !this._doing.wide()));
    const form = this._draft.isBegun() && !this._doing.creating() ? [{ terminal: null, isBeside: false }] : [];
    return [...form, ...lines.map((terminal) => ({ terminal, isBeside: false })), ...below.map((terminal) => ({ terminal, isBeside: true }))];
  });
  /** Whose they are. */
  public readonly names = computed(() => this.all().map(({ terminal }) => terminal?.name ?? 'New terminal').join(', '));

  private readonly _desk = inject(Desk);
  private readonly _doing = inject(Doing);
  private readonly _draft = inject(Draft);
  private readonly _replies = inject(Replies);
}
