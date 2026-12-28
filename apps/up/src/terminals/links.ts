import type { Link } from '@gripterm/protocol';
import type headless from '@xterm/headless';

const LINK = 8;
/** What was written longer ago has left the screen. */
const MOST = 500;
/** An agent that draws only what has changed writes a piece of a link now and then. Such a piece may stand anywhere. */
const SHORTEST = 3;

interface Begun {
  readonly address: string;
  readonly row: number;
  readonly column: number;
  /** Follows the row when the text moves up. Only the ordinary screen has such marks, and the full one does not move. */
  readonly marker: headless.IMarker | undefined;
}

/** Where the words of a screen lead that a program has made links. A picture of the screen has only the words. */
export class Links {
  private readonly _terminal: headless.Terminal;
  private readonly _all = new Map<string, Link>();
  private _begun: Begun | null = null;

  constructor(terminal: headless.Terminal) {
    this._terminal = terminal;
    terminal.parser.registerOscHandler(LINK, (data) => {
      this._end();
      const address = data.slice(data.indexOf(';') + 1);
      if (address !== '') this._begin(address);
      return false;
    });
  }

  public get all(): readonly Link[] {
    return [...this._all.values()];
  }

  private _begin(address: string): void {
    const { baseY, cursorY, cursorX } = this._terminal.buffer.active;
    this._begun = { address, row: baseY + cursorY, column: cursorX, marker: this._terminal.registerMarker(0) };
  }

  private _end(): void {
    if (this._begun === null) return;
    const { address, marker } = this._begun;
    for (const words of this._wordsSince(this._begun)) {
      const key = `${words}\n${address}`;
      this._all.delete(key);
      if (words.length >= SHORTEST) this._all.set(key, { words, address });
    }
    for (const [oldest] of [...this._all].slice(0, Math.max(0, this._all.size - MOST))) this._all.delete(oldest);
    marker?.dispose();
    this._begun = null;
  }

  /** What was written since then, in one piece as long as only the edge of the screen has broken it. */
  private _wordsSince({ row, column, marker }: Begun): readonly string[] {
    const { active } = this._terminal.buffer;
    const first = marker?.line ?? row;
    const last = active.baseY + active.cursorY;
    const lines = Array.from({ length: Math.max(0, last - first + 1) }, (_, place) => active.getLine(first + place)).filter((line) => line !== undefined);
    const pieces = lines.map((line, place) => ({
      goesOn: line.isWrapped && place > 0,
      text: line.translateToString(true, place === 0 ? column : 0, place === lines.length - 1 ? active.cursorX : undefined),
    }));
    return pieces.reduce<readonly string[]>((words, { goesOn, text }) => (goesOn ? [...words.slice(0, -1), `${words.at(-1)}${text}`] : [...words, text]), []).map((words) => words.trim());
  }
}
