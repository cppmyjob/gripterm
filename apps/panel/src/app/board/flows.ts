import { Injectable, inject, signal } from '@angular/core';
import type { WorkflowChange } from '@gripterm/core';
import type { LaneView } from '@gripterm/protocol';
import { Board } from './board';
import { Moves } from './moves';

/** How one calls the workflow of a lane, also when nobody has ever been able to read it. */
export const calledAs = ({ id, workflow }: LaneView): string => workflow?.name ?? id;

/** What a person does with the workflows themselves: each thing is one step that they can take back. */
@Injectable()
export class Flows {
  /** The lane that is changed row by row now. */
  public readonly changing = signal<string | null>(null);
  /** The one whose file is shown beside the board. */
  public readonly shown = signal<string | null>(null);

  private readonly _board = inject(Board);
  private readonly _moves = inject(Moves);

  /** Tells why it cannot be so. The field it was written into says that. */
  public async tries({ id }: LaneView, change: WorkflowChange): Promise<string | null> {
    return await this._moves.tries({ kind: 'change-workflow', workflow: id, change });
  }

  /** `words` say what was done, where that is not seen at once. */
  public async change({ id }: LaneView, change: WorkflowChange, words: string | null = null): Promise<boolean> {
    return await this._moves.does({ kind: 'change-workflow', workflow: id, change }, () => words);
  }

  /** It stands above the others. */
  public async bring({ text, name }: { readonly text: string; readonly name: string }): Promise<boolean> {
    const before = new Set(this._board.lanes().map(({ id }) => id));
    const isDone = await this._moves.does({ kind: 'add-workflow', text }, () => `${name} is on the board`);
    const added = this._board.lanes().find(({ id }) => !before.has(id));
    if (added !== undefined) this._board.lead(added.id);
    return isDone;
  }

  public begin({ id }: LaneView): void {
    if (this._board.folded().has(id)) this._board.fold(id);
    this.changing.set(id);
  }

  /** No terminal is closed with that. */
  public async takeOff(lane: LaneView): Promise<void> {
    const isDone = await this._moves.does({ kind: 'take-workflow-off', workflow: lane.id }, () => `${calledAs(lane)} is off the board. Its terminals stay`);
    if (!isDone) return;
    this.changing.update((id) => (id === lane.id ? null : id));
    this.shown.update((id) => (id === lane.id ? null : id));
  }
}
