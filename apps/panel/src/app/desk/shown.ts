import { Injectable, inject, signal } from '@angular/core';
import { groupOf, sameAddress } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Sizes } from '../settings/sizes';

/**
 * Who stands in the list: everybody, or only the terminals of the workflow where the one in front
 * is. So that one is always in the list, however somebody has come to it, and nothing has to be
 * remembered but that the person wants one workflow at a time.
 */
@Injectable()
export class Shown {
  private readonly _sizes = inject(Sizes);
  /** In which workflow each of them is, by its number; null for none. The board tells of a terminal before the list does, so what was known of one that has no card any more stays until that is gone too. */
  private readonly _workflows = signal<ReadonlyMap<number, string | null>>(new Map());

  constructor() {
    inject(CONNECTION).onLetter((letter) => {
      if (letter.kind === 'board') this._workflows.update((before) => new Map([...before, ...letter.cards.map(({ address, at }) => [address.number, at?.workflow ?? null] as const)]));
    });
  }

  /** The one of the first in its group: whoever stands below that works for it. */
  public workflowOf(terminals: readonly TerminalView[], one: TerminalView): string | null {
    return this._workflows().get((groupOf(terminals, one)[0] ?? one).address.number) ?? null;
  }

  /** Whose terminals stand in the list with this one in front: those of a workflow, or null for those in none; undefined when it is everybody. */
  public of(terminals: readonly TerminalView[], front: TerminalView | null): string | null | undefined {
    return front !== null && this._sizes.list().byWorkflow === true ? this.workflowOf(terminals, front) : undefined;
  }

  public among(terminals: readonly TerminalView[], front: TerminalView | null): readonly TerminalView[] {
    const of = this.of(terminals, front);
    return of === undefined ? terminals : terminals.filter((one) => this.workflowOf(terminals, one) === of);
  }
}

/** Whoever of these stood below somebody who is gone, or else above, and is there still. */
export function besides(before: readonly TerminalView[], gone: TerminalView | null, now: readonly TerminalView[]): TerminalView | undefined {
  const place = before.findIndex((one) => one === gone);
  return [...before.slice(place + 1), ...before.slice(0, Math.max(0, place)).toReversed()].map(({ address }) => now.find((one) => sameAddress(one.address, address))).find((one) => one !== undefined);
}
