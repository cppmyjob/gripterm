import type { OpenedWindow } from './window.ts';

interface Seen {
  readonly name: string;
  readonly kind: string;
  readonly at: number;
}

const PAUSE_MS = 25;

/** Runs in the page. */
const WATCH = `
  const list = document.querySelector('g-terminal-list');
  const last = new Map();
  const look = () => {
    for (const row of list.querySelectorAll('li button')) {
      const name = row.querySelector('.name').textContent;
      const kind = row.dataset.state;
      if (last.get(name) !== kind) globalThis.seen.push({ name, kind, at: Date.now() });
      last.set(name, kind);
    }
  };
  globalThis.seen = [];
  look();
  new MutationObserver(look).observe(list, { subtree: true, childList: true, characterData: true, attributes: true });
`;

/** Writes down every state a person could have seen in the list, and when. */
export class WatchedList {
  private readonly _window: OpenedWindow;
  private _passed = 0;

  private constructor(window: OpenedWindow) {
    this._window = window;
  }

  public static async of(window: OpenedWindow): Promise<WatchedList> {
    await window.page.evaluate(WATCH);
    return new WatchedList(window);
  }

  /** From now on only what is new counts. */
  public async forget(): Promise<void> {
    this._passed = (await this._seen()).length;
  }

  /** When the list showed this state, or null when it did not within the time. What was shown before it is passed over. */
  public async when(name: string, kind: string, withinMs: number): Promise<number | null> {
    const end = Date.now() + withinMs;
    while (Date.now() < end) {
      const fresh = (await this._seen()).slice(this._passed);
      const place = fresh.findIndex((state) => state.name === name && state.kind === kind);
      if (place !== -1) {
        this._passed += place + 1;
        return fresh[place]?.at ?? null;
      }
      await new Promise((resolve) => { setTimeout(resolve, PAUSE_MS); });
    }
    return null;
  }

  private async _seen(): Promise<readonly Seen[]> {
    return await this._window.page.evaluate('globalThis.seen');
  }
}
