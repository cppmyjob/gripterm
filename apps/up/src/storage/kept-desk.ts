import { type Address, type Desk, type Done, boardOf } from '@gripterm/core';
import type { Journal } from '../journal';
import { DeskFile } from './desk-file';
import { DoneFiles } from './done-files';
import { Memo } from './memo';
import { Settled } from './settled';
import { TasksFile } from './tasks-file';

interface Around {
  /** The data folder. */
  readonly folder: string;
  readonly machineName: string;
  readonly journal: Journal;
  readonly complain: (words: string) => void;
}

/** The desk on the disk. The list of terminals, what lies on the board for later and what is done have files of their own, and are written down together. */
export class KeptDesk {
  /** As it was left. */
  public readonly desk: Desk;
  /** Those whose programs were running then. */
  public readonly running: readonly Address[];

  private readonly _done: DoneFiles;
  private readonly _settled: Settled;
  private readonly _memos: readonly { readonly end: () => void }[];

  constructor({ folder, machineName, journal, complain }: Around) {
    const now = Date.now();
    const [list, tasks] = [new DeskFile(folder, machineName), new TasksFile(folder)];
    const { desk: left, running, putAside, copied } = list.read(now);
    if (putAside !== null) complain(`The list of terminals could not be read. It was put aside: ${putAside}`);
    if (copied !== null) complain(`Something about the board could not be read, so a card may stand in no workflow now or be gone. The terminals are all there. ${'to' in copied ? `This is how it was written down: ${copied.to}` : `No copy could be made of how it was written down: ${copied.refused}`}`);
    const { desk, putAside: tasksAside } = tasks.addTo(left, now);
    if (tasksAside !== null) complain(`What lay on the board for later could not be read. It was put aside: ${tasksAside}`);
    [this.desk, this.running] = [desk, running];
    this._done = new DoneFiles({ folder, at: (number) => ({ machine: desk.machine.id, number }), journal: (line) => { journal.write(line); }, complain });
    let last = desk;
    const byList = new Memo('The list of terminals', list, complain);
    const writeList = (): void => { byList.write(this._withAll(last)); };
    const byDone = new Memo('What is done', this._done, complain, writeList);
    const byTasks = new Memo('What lies on the board for later', { write: (next: Desk): void => { if (byList.isLate) throw new Error('The list of terminals has to be there first.'); tasks.write(next); } }, complain);
    // First what has gone from the board, and then the board without it; and who has begun is there before the work is gone that it has begun with. So nothing is lost when the power fails between two of them, or the disk does not take one.
    this._settled = new Settled(desk, (next) => {
      last = next;
      byDone.write(boardOf(next).done);
      writeList();
      byTasks.write(next);
    });
    this._memos = [byDone, byList, byTasks];
  }

  public write(desk: Desk): void {
    this._settled.write(desk);
  }

  /** What was called done in all the time before. In the end that is much, so it is read apart from the rest. */
  public done(): readonly Done[] {
    return this._done.read();
  }

  /** Nothing is written down any more. */
  public end(): void {
    this._settled.end();
    for (const memo of this._memos) memo.end();
  }

  /** What its month has not taken yet stands on the board still, for whoever reads that. */
  private _withAll(desk: Desk): Desk {
    const missing = this._done.lacks(boardOf(desk).done);
    return missing.length === 0 ? desk : { ...desk, board: { ...boardOf(desk), closed: [...boardOf(desk).closed, ...missing.map(({ card }) => card)] } };
  }
}
