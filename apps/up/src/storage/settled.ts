import { type Desk, type Terminal, find } from '@gripterm/core';

/** So long an end has to last before it counts. */
const LASTS_MS = 10_000;

const isFresh = ({ state, since }: Terminal, now: number): boolean => (state.kind === 'stopped' || state.kind === 'unclear') && now - since < LASTS_MS;

/** What its agent did, and why the person should come. The name and all that the person has written are something else. */
const runOf = ({ state, since, reason = null, isInTurn = false, restedSince = null }: Terminal): Partial<Terminal> => ({ state, since, reason, isInTurn, restedSince });

/**
 * Writes the desk down, but not the end of an agent that has only just come: it may be the
 * beginning of the end of everything. When Windows shuts down it closes the agents, the window
 * and this program in any order, and the next time they shall be as they were before that.
 */
export class Settled {
  private readonly _write: (desk: Desk) => void;
  private _last: Desk;
  private _later: ReturnType<typeof setTimeout> | undefined;

  constructor(desk: Desk, write: (desk: Desk) => void) {
    this._last = desk;
    this._write = write;
  }

  public write(desk: Desk): void {
    this.end();
    const now = Date.now();
    const before = this._last;
    this._last = { ...desk, terminals: desk.terminals.map((terminal) => {
      const was = isFresh(terminal, now) ? find(before, terminal.address) : undefined;
      return was === undefined ? terminal : { ...terminal, ...runOf(was) };
    }) };
    this._write(this._last);
    if (desk.terminals.some((terminal) => isFresh(terminal, now))) this._later = setTimeout(() => { this.write(desk); }, LASTS_MS);
  }

  /** What has not lasted long enough by now is not written down any more. */
  public end(): void {
    clearTimeout(this._later);
  }
}
