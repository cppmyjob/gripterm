import { type Address, sameAddress } from '@gripterm/core';

/** Where the person is, as their pages tell it: which terminal each of them shows them, and with which they are in the middle of something. */
export class Whereabouts {
  /** By the page, and since when. */
  private readonly _inView = new Map<string, { readonly terminal: Address; readonly since: number }>();
  private readonly _held = new Map<string, readonly Address[]>();

  /** Those they have before them now. */
  public get inView(): readonly Address[] {
    return [...this._inView.values()].map(({ terminal }) => terminal);
  }

  /** They look at this one on that page now, or at none. Answers with the one they have turned away from. */
  public look(page: string, terminal: Address | null): Address | null {
    const before = this._inView.get(page)?.terminal ?? null;
    if (terminal === null) this._inView.delete(page);
    else this._inView.set(page, { terminal, since: Date.now() });
    return before !== null && this.inViewMs(before) === null ? before : null;
  }

  /** For so long they have it before them; null when they have not. */
  public inViewMs(address: Address): number | null {
    const one = [...this._inView.values()].find(({ terminal }) => sameAddress(terminal, address));
    return one === undefined ? null : Date.now() - one.since;
  }

  /** On that page they are in the middle of something with these. */
  public hold(page: string, terminals: readonly Address[]): void {
    this._held.set(page, terminals);
  }

  public isHeld(address: Address): boolean {
    return [...this._held.values()].flat().some((one) => sameAddress(one, address));
  }
}
