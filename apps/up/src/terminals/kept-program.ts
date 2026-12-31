import { type ChildProcess, fork } from 'node:child_process';
import type { Size } from '@gripterm/protocol';
import type { Program } from '../programs/ask';
import { here } from '../system/here';
import type { FromKeeper, ToKeeper } from './keeper-messages';

/** A keeper that has not gone by then is taken away, and its terminal with it. */
const PATIENCE_MS = here.leavesWithinMs;
/** Until the console has said its first word the keeper waits for that, and on a busy computer it takes a while. */
const PATIENCE_AT_THE_START_MS = 12_000;

export interface Hears {
  readonly started: (pid: number) => void;
  readonly text: (text: string) => void;
  /** Told once. `why` is there when the program could not start, or its keeper has fallen. */
  readonly ended: (code: number | null, why: string | null) => void;
}

/** A program in a terminal, as this process sees it: through the keeper that holds the terminal. */
export class KeptProgram {
  private readonly _keeper: ChildProcess;
  private readonly _hears: Hears;
  private readonly _keys = here.newKeys();
  /** Of the program in the terminal. */
  private _pid: number | null = null;
  private _stopping = false;
  private _hasSpoken = false;
  private _over = false;

  constructor(keeperFile: string, program: Program, size: Size, hears: Hears) {
    this._hears = hears;
    this._keeper = fork(keeperFile, [], { execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true });
    this._keeper.on('message', (message) => { this._hear(message as FromKeeper); });
    this._keeper.on('error', (error) => { this._end(null, error.message); });
    // Not `exit`: its last words may still be on their way then.
    this._keeper.on('close', () => { this._end(null, this._stopping ? null : 'The keeper of this terminal has fallen.'); });
    this._say({ kind: 'start', program, size });
  }

  public get keeperPid(): number {
    return this._keeper.pid ?? 0;
  }

  public write(text: string): void {
    this._say({ kind: 'write', text: this._keys.from(text) });
  }

  public resize(size: Size): void {
    this._say({ kind: 'size', size });
  }

  /** Holds the output back at its source, or lets it go again. */
  public hold(on: boolean): void {
    this._say({ kind: on ? 'pause' : 'resume' });
  }

  /** Ends the program and everything it has started. They may take a moment to say goodbye, and nobody waits for that. */
  public stop(): void {
    this._stopping = true;
    this._say({ kind: 'stop' });
    setTimeout(() => { this._takeAway(); }, this._hasSpoken ? PATIENCE_MS : PATIENCE_AT_THE_START_MS).unref();
  }

  /** A program that has not come to its console yet does not go with it. The keeper holds its number, so that one goes last. */
  private _takeAway(): void {
    try {
      if (!this._hasSpoken && !this._over && this._pid !== null) process.kill(this._pid);
    } catch {
      // It has gone by itself.
    }
    // It may have been told to hear nothing less.
    this._keeper.kill('SIGKILL');
  }

  private _say(message: ToKeeper): void {
    if (this._over || !this._keeper.connected) return;
    // It may fall at this very moment. That is heard of through its exit.
    this._keeper.send(message, () => undefined);
  }

  private _hear(message: FromKeeper): void {
    switch (message.kind) {
      case 'started': this._pid = message.pid; this._hears.started(message.pid); break;
      case 'text': this._hasSpoken = true; this._hears.text(message.text); break;
      case 'failed': this._end(null, message.why); break;
      case 'ended': this._end(message.code, null); break;
    }
  }

  private _end(code: number | null, why: string | null): void {
    if (this._over) return;
    this._over = true;
    this._hears.ended(code, why);
  }
}
