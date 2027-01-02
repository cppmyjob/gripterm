import type { Seen } from '@gripterm/core';
import { type Link, SCROLLBACK, type Size } from '@gripterm/protocol';
import { SerializeAddon } from '@xterm/addon-serialize';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import headless from '@xterm/headless';
import { asShown } from './as-shown';
import { Links } from './links';

const ESC = '\u001B';
const CURSOR = 25;
const UPDATE = 2026;
const LINK = 8;
/** With these a program asks for the colour of the letters and of the paper. */
const INK = 10;
const PAPER = 11;
/** Three ways to leave the full screen, from the oldest to the one that is used today. */
const FULL_SCREEN = { first: 47, second: 1047, third: 1049 };
/** The ways to report the mouse. Without the right one a click means something else to the program. */
const MOUSE_REPORTS = { utf8: 1005, sgr: 1006, urxvt: 1015, sgrPixels: 1016 };
const OPENS_THE_FULL_SCREEN = `${ESC}[?${FULL_SCREEN.third}h`;
const NO_REGIONS = { normal: null, alternate: null };
const LEFT_OUT = [UPDATE, ...Object.values(MOUSE_REPORTS)];

const NOTHING: Seen = { rows: [], written: [], cursor: null };

/** The colours of a terminal, as "#rrggbb". */
export interface Colours {
  readonly ink: string;
  readonly paper: string;
}
/** What a program hears that asks for them; null when it is not to hear anything. */
export interface Look {
  readonly colours: Colours | null;
}
const SAYS_NOTHING: Look = { colours: null };
/** As a terminal says it: each part twice, because there may be finer ones. */
const inParts = (colour: string): string => `rgb:${[...colour.matchAll(/[\da-f]{2}/giu)].map(([part]) => `${part}${part}`).join('/')}`;

export interface Picture {
  readonly text: string;
  readonly size: Size;
  readonly links: readonly Link[];
}

/** A line without what is pale. An agent that draws its cursor itself lays it over the first sign of its hint. */
function withoutHints(line: headless.IBufferLine): string {
  const cells = Array.from({ length: line.length }, (_, column) => line.getCell(column)).filter((cell) => cell !== undefined && cell.getWidth() > 0) as readonly headless.IBufferCell[];
  const isPale = (cell: headless.IBufferCell | undefined): boolean => cell !== undefined && cell.isDim() !== 0;
  return cells.map((cell, place) => (isPale(cell) || (cell.isInverse() !== 0 && isPale(cells[place + 1])) ? ' ' : cell.getChars() || ' ')).join('').trimEnd();
}

/**
 * The screen of a terminal, kept where its program runs.
 *
 * Nobody has to look for the program to work: this screen answers what it asks its
 * terminal. A page that comes gets a picture and then goes on with the stream.
 */
export class Screen {
  private readonly _terminal: headless.Terminal;
  private readonly _shown: headless.Terminal;
  private readonly _serialize = new SerializeAddon();
  private readonly _links = new Links();
  /** Modes that are on and that the library leaves out of a picture. */
  private readonly _modes = new Set<number>();
  private _cursorHidden = false;
  /** The ordinary screen and the full one have each their own. */
  private _regions: Record<'alternate' | 'normal', string | null> = { ...NO_REGIONS };
  private _unread = 0;
  private _over = false;
  private readonly _readers: ((left: number) => void)[] = [];
  /** Those who look and have not seen anything yet. */
  private readonly _looking = new Set<(seen: Seen) => void>();
  private readonly _answers: ((text: string) => void)[] = [];

  /** In the `look` of the window stands which colours the terminal has just now. */
  constructor({ cols, rows }: Size, windowsBuild: number | null, look: Look = SAYS_NOTHING) {
    this._terminal = new headless.Terminal({
      cols,
      rows,
      scrollback: SCROLLBACK,
      allowProposedApi: true,
      ...(windowsBuild === null ? {} : { windowsPty: { backend: 'conpty', buildNumber: windowsBuild } }),
    });
    this._shown = asShown(this._terminal);
    const drawing: headless.ITerminalAddon = this._serialize;
    drawing.activate(this._shown);
    // Without it some signs are one cell wide here and two in the program, and every line after them is off.
    this._terminal.loadAddon(new Unicode11Addon());
    this._terminal.unicode.activeVersion = '11';
    this._watchModes();
    for (const [question, name] of [[INK, 'ink'], [PAPER, 'paper']] as const) {
      this._terminal.parser.registerOscHandler(question, (said) => {
        const now = said === '?' ? look.colours : null;
        if (now !== null) for (const answer of this._answers) answer(`${ESC}]${question};${inParts(now[name])}${ESC}\\`);
        return said === '?';
      });
    }
  }

  /** Characters it was given and has not read yet. */
  public get unread(): number {
    return this._unread;
  }

  /** The program tells a text that is pasted from keys that are pressed. */
  public get knowsPastes(): boolean {
    return this._terminal.modes.bracketedPasteMode;
  }

  /** There is something to read. */
  public get shows(): boolean {
    const { active } = this._terminal.buffer;
    return Array.from({ length: active.length }, (_, line) => active.getLine(line)?.translateToString(true) ?? '').some((text) => text !== '');
  }

  /** The last lines, as somebody reads them. One that was too long for the screen is one line again. */
  public lines(most: number): readonly string[] {
    const { active } = this._shown.buffer;
    const lines: string[] = [];
    for (let row = Math.max(0, active.length - most); row < active.length; row += 1) {
      const line = active.getLine(row);
      const text = line?.translateToString(true) ?? '';
      if (line?.isWrapped === true && lines.length > 0) lines.push(`${lines.pop() ?? ''}${text}`);
      else lines.push(text);
    }
    return lines;
  }

  /** The program has written a link, and this is where it leads. */
  public onLink(listener: (address: string) => void): void {
    // Before the address there may be a number, and the end of a link is one without an address.
    this._terminal.parser.registerOscHandler(LINK, (data) => {
      const address = data.slice(data.indexOf(';') + 1);
      if (address !== '') listener(address);
      return false;
    });
  }

  /** Only whole pieces, see `Pieces`. */
  public feed(piece: string): void {
    this._unread += piece.length;
    this._write(piece, () => {
      this._unread -= piece.length;
      this._links.read(piece);
      for (const listener of this._readers) listener(this._unread);
    });
  }

  /** After everything that was fed before it: that was written for the old size. */
  public resize({ cols, rows }: Size): void {
    this._write('', () => {
      this._terminal.resize(cols, rows);
      this._regions = { ...NO_REGIONS };
    });
  }

  /** What has been fed so far, as text that draws it again. Taken when all of that has been read and nothing after it. */
  public picture(then: (picture: Picture) => void): void {
    this._write('', () => {
      // The full screen fills itself with the colour that is in use when it is opened, and there this one is not meant.
      const text = this._serialize.serialize().replace(OPENS_THE_FULL_SCREEN, `${ESC}[0m${OPENS_THE_FULL_SCREEN}`);
      then({ text: text + this._leftOut(), size: { cols: this._terminal.cols, rows: this._terminal.rows }, links: this._links.all });
    });
  }

  /** What somebody sees who looks at it now, when all that has been fed so far has been read. Nothing, when it is thrown away before that: nobody waits for ever. */
  public look(then: (seen: Seen) => void): void {
    if (this._over) { then(NOTHING); return; }
    this._looking.add(then);
    this._write('', () => {
      this._looking.delete(then);
      const { active } = this._shown.buffer;
      const lines = Array.from({ length: this._terminal.rows }, (_, row) => active.getLine(active.baseY + row)).filter((line) => line !== undefined);
      then({ rows: lines.map((line) => line.translateToString(true)), written: lines.map(withoutHints), cursor: this._cursorHidden ? null : active.cursorY });
    });
  }

  /** What the program has to hear back from its terminal. */
  public onAnswer(listener: (text: string) => void): void {
    this._terminal.onData(listener);
    this._answers.push(listener);
  }

  public onTitle(listener: (title: string) => void): void {
    this._terminal.onTitleChange(listener);
  }

  public onRead(listener: (left: number) => void): void {
    this._readers.push(listener);
  }

  public dispose(): void {
    this._over = true;
    this._terminal.dispose();
    for (const then of this._looking) then(NOTHING);
    this._looking.clear();
  }

  /** The library goes on with what it was given even after it was thrown away, and complains about it. */
  private _write(text: string, then: () => void): void {
    if (!this._over) this._terminal.write(text, () => { if (!this._over) then(); });
  }

  /** The library has no way to ask for these, so they are seen as they pass by. */
  private _watchModes(): void {
    const { parser } = this._terminal;
    const passBy = (see: () => void): boolean => { see(); return false; };
    parser.registerCsiHandler({ prefix: '?', final: 'h' }, (modes) => passBy(() => { this._switch(modes, true); }));
    parser.registerCsiHandler({ prefix: '?', final: 'l' }, (modes) => passBy(() => { this._switch(modes, false); }));
    parser.registerCsiHandler({ final: 'r' }, (region) => passBy(() => { this._regions[this._terminal.buffer.active.type] = region.every((line) => line === 0) ? null : region.join(';'); }));
    parser.registerEscHandler({ final: 'c' }, () => passBy(() => { this._reset(); }));
    parser.registerCsiHandler({ intermediates: '!', final: 'p' }, () => passBy(() => { this._cursorHidden = false; this._regions[this._terminal.buffer.active.type] = null; }));
  }

  private _switch(modes: readonly (number | readonly number[])[], on: boolean): void {
    for (const mode of modes) {
      if (mode === CURSOR) this._cursorHidden = !on;
      // The full screen is cleared when a program leaves it, and its region goes too.
      if (!on && Object.values(FULL_SCREEN).includes(Number(mode))) this._regions.alternate = null;
      if (typeof mode !== 'number' || !LEFT_OUT.includes(mode)) continue;
      if (on) this._modes.add(mode);
      else this._modes.delete(mode);
    }
  }

  private _reset(): void {
    this._modes.clear();
    this._cursorHidden = false;
    this._regions = { ...NO_REGIONS };
  }

  private _leftOut(): string {
    const { active } = this._terminal.buffer;
    const lines = this._regions[active.type];
    const region = lines === null ? '' : `${ESC}[${lines}r`;
    // The library leads the cursor there step by step from the end of what it has drawn, and when that row is full to its edge it goes one cell too far. Only a cursor that waits behind the last cell for the next letter has no address. A new region sends it home.
    const isWaiting = active.cursorX === this._terminal.cols;
    const place = isWaiting && lines === null ? '' : `${ESC}[${active.cursorY + 1};${active.cursorX + 1}H`;
    const modes = [...this._modes].map((mode) => `${ESC}[?${mode}h`).join('');
    return `${region}${place}${this._cursorHidden ? `${ESC}[?${CURSOR}l` : ''}${modes}`;
  }
}
