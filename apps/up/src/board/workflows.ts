import type { Lane } from '@gripterm/core';
import type { WorkflowFiles } from './workflow-files';

/** What somebody writes into a file by hand stands on the board two seconds later at most. */
const LOOKS_EVERY_MS = 1500;

/** Looks after the files of the workflows, whether the board is open or not: the agents hear of the stages too. */
export class Workflows {
  private readonly _files: Pick<WorkflowFiles, 'look'>;
  private readonly _tell: (lanes: readonly Lane[]) => void;
  private _again: ReturnType<typeof setTimeout> | undefined;
  private _isOver = false;

  constructor(files: Pick<WorkflowFiles, 'look'>, tell: (lanes: readonly Lane[]) => void) {
    this._files = files;
    this._tell = tell;
  }

  /** Tells what is new there from now on. */
  public begin(): void {
    this._again = setTimeout(() => { void this._look(); }, LOOKS_EVERY_MS);
  }

  /** Somebody else has written there, and the person wants to see it before they do anything more. */
  public lookNow(): void {
    clearTimeout(this._again);
    void this._look();
  }

  public end(): void {
    this._isOver = true;
    clearTimeout(this._again);
  }

  private async _look(): Promise<void> {
    const lanes = await this._files.look();
    if (this._isOver) return;
    this._tell(lanes);
    this.begin();
  }
}
