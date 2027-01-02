import type { Deed } from '@gripterm/core';

/** Each of these is a step the person can take back, or takes one back. */
const STEPS: ReadonlySet<Deed['kind']> = new Set(['add-workflow', 'by-command', 'change-workflow', 'close', 'close-finished', 'drop-done', 'is-done', 'let-go', 'let-on', 'open-again', 'place', 'put-back', 'put-down', 'take-off', 'take-workflow-off', 'undo', 'wait-for']);

/** What the person does on the board is done one after the other. The bin of the system may keep one waiting, and the next one counts on what that has done. */
export class InTurn {
  private _last: Promise<unknown> = Promise.resolve();

  /** All other deeds wait for nobody. */
  public async after<Answer>({ kind }: Deed, does: () => Promise<Answer>): Promise<Answer> {
    if (!STEPS.has(kind)) return await does();
    const answer = this._last.then(does);
    this._last = answer.catch(() => null);
    return await answer;
  }
}
