import { type Address, type Desk, type News, type Reason, type Terminal, asksToWrite, keyOf, nameOf, reasonShown, whyCome } from '@gripterm/core';
import type { WordsView } from '@gripterm/protocol';

/**
 * What the agents have asked or said last. It is for the eyes of the person: it is written
 * down nowhere, and is gone with this program.
 */
export class LastWords {
  /** With the time of the reason they belong to. One that comes back brings them back. */
  private readonly _last = new Map<string, { readonly since: number; readonly words: string }>();
  private readonly _asked = new Map<string, string>();

  /** Something has become known about a terminal. `reason` is why the person should come there now, and `words` may have given it. */
  public hear(terminal: Address, news: News, { words, reason }: { readonly words: string | null; readonly reason: Reason | null }): void {
    // Nobody asks any more what the program has asked that is gone.
    if (news.kind === 'ended') this.ask(terminal, null);
    if (news.kind !== 'turn-over') return;
    // An older question may hold, and then its own words go with it.
    if (words !== null && reason?.since === news.at) this._last.set(keyOf(terminal), { since: news.at, words });
    // It has an answer after all, and only its beginning is gone. What was said of this end before is not true any more.
    else if (news.how === 'words' && this._last.get(keyOf(terminal))?.since === news.at) this._last.delete(keyOf(terminal));
  }

  /** What it asks on its screen now, while it waits; null when it does not. */
  public ask(terminal: Address, words: string | null): void {
    if (words === null) this._asked.delete(keyOf(terminal));
    else this._asked.set(keyOf(terminal), words);
  }

  public forget(terminal: Address): void {
    this._last.delete(keyOf(terminal));
    this._asked.delete(keyOf(terminal));
  }

  /** Those that go with what the list says of its terminals now. */
  public on({ terminals }: Desk): readonly WordsView[] {
    return terminals.flatMap((terminal) => {
      const words = this._of(terminal, terminals);
      return words === undefined ? [] : [{ terminal: terminal.address, words }];
    });
  }

  private _of(terminal: Terminal, terminals: readonly Terminal[]): string | undefined {
    const key = keyOf(terminal.address);
    if (terminal.state.kind === 'waiting') return this._asked.get(key);
    const asks = asksToWrite(terminals, terminal);
    if (asks !== null && reasonShown({ state: terminal.state, reason: whyCome(terminals, terminal) })?.kind === 'writes-on') return `May it go on writing to "${nameOf(terminals, asks.to)}"?`;
    const last = this._last.get(key);
    return last !== undefined && last.since === reasonShown(terminal)?.since ? last.words : undefined;
  }
}
