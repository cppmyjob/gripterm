import { looksLikeAFile, mentionsOn } from '@gripterm/core';
import type { Link } from '@gripterm/protocol';
import type { IBufferCell, ILink, ILinkProvider, Terminal } from '@xterm/xterm';
import { isMain } from '../look/this-system';

/** Words on the screen that lead somewhere. */
export interface Pointed {
  readonly words: string;
  /** The line of the file that is named after them. */
  readonly line: number | null;
  /** The files that are known by them where the agent works. */
  readonly files: readonly string[];
  /** Where the agent itself has said that they lead. */
  readonly addresses: readonly string[];
}

export interface Spot {
  readonly x: number;
  readonly y: number;
}

export interface Follower {
  /** Which files there are by these words, for each of them. */
  readonly find: (words: readonly string[]) => Promise<readonly (readonly string[])[]>;
  /** The mouse is over that, or over nothing that leads anywhere. */
  readonly over: (pointed: Pointed | null) => void;
  /** Somebody wants to go there. */
  readonly pressed: (pointed: Pointed, at: Spot) => void;
}

/** A sign on the screen by its row, counted from the beginning of all that is kept, and its column. */
interface Cell {
  readonly row: number;
  readonly column: number;
}
interface Lead extends Pointed {
  readonly from: Cell;
  /** After the last sign. */
  readonly to: Cell;
}
interface Row {
  readonly text: string;
  /** Where every sign of the text stands, and where the next one would: some are two columns wide. */
  readonly columns: readonly number[];
}

/** One path may be broken over that many rows and one more. */
const AROUND = 5;
const LEFT = 0;
const ADDRESS_OF_THE_WEB = /https?:\/\/[^\s"'<>`\u2500-\u259F]+/giu;
const AFTER_AN_ADDRESS = /[)\]}.,:;!?*_]+$/u;
const OF_A_WORD = /[\p{L}\p{N}_]/u;

const isBefore = (one: Cell, other: Cell): boolean => one.row < other.row || (one.row === other.row && one.column < other.column);
const meet = (one: Lead, other: Lead): boolean => isBefore(one.from, other.to) && isBefore(other.from, one.to);
const cuts = (one: string | undefined, other: string | undefined): boolean => OF_A_WORD.test(one ?? '') && OF_A_WORD.test(other ?? '');

/** An empty cell looks like a space. */
function signOf(cell: IBufferCell | undefined): string {
  const signs = cell?.getChars() ?? '';
  return signs === '' ? ' ' : signs;
}

/** Every place where these words stand and are not a part of longer ones. */
function placesOf(words: string, text: string): readonly number[] {
  const places: number[] = [];
  for (let at = text.indexOf(words); at !== -1; at = text.indexOf(words, at + 1)) {
    if (!cuts(text[at - 1], words[0]) && !cuts(words.at(-1), text[at + words.length])) places.push(at);
  }
  return places;
}

/**
 * Finds what leads somewhere under the mouse. With Ctrl a click goes there, and the agent
 * hears nothing of that click: it may listen to the mouse, and open the file elsewhere.
 */
export class Pointing implements ILinkProvider {
  private readonly _terminal: Terminal;
  private readonly _follower: Follower;
  private _links: readonly Link[] = [];
  private _over: Pointed | null = null;
  /** Where the mouse is on the page; null when it is somewhere else. */
  private _mouse: Pick<MouseEvent, 'clientX' | 'clientY'> | null = null;
  /** The row the library has asked about, and what stood there then. */
  private _asked: { readonly row: number; readonly text: string | null } | null = null;
  /** The library is made to forget that row. */
  private _forgets = false;

  constructor(terminal: Terminal, place: HTMLElement, follower: Follower) {
    this._terminal = terminal;
    this._follower = follower;
    // The library knows by itself where the links lead that were written while somebody looked.
    terminal.options.linkHandler = {
      activate: () => undefined,
      hover: (_event, address) => { this._point({ words: address, line: null, files: [], addresses: [address] }); },
      leave: () => { this._point(null); },
      allowNonHttpProtocols: true,
    };
    terminal.registerLinkProvider(this);
    for (const kind of ['mousedown', 'mouseup', 'click'] as const) place.addEventListener(kind, (event) => { this._take(event); }, { capture: true });
    place.addEventListener('mousemove', (event) => { this._move(event); }, { capture: true });
    place.addEventListener('mouseleave', () => { this._mouse = null; });
  }

  /** A whole picture is drawn, and these are the links in it: its text does not say where they lead. */
  public begin(links: readonly Link[]): void {
    this._links = links;
    this._asked &&= { ...this._asked, text: null };
    this._point(null);
  }

  public provideLinks(row: number, callback: (links: ILink[] | undefined) => void): void {
    if (this._forgets) { callback(undefined); return; }
    this._asked = { row: row - 1, text: this._around(row - 1) };
    void this._leadsIn(row - 1).then((leads) => {
      callback(leads.map((lead) => this._asLink(lead)));
      this._moveAgain();
    });
  }

  private _point(pointed: Pointed | null): void {
    this._over = pointed;
    this._follower.over(pointed);
  }

  private _take(event: MouseEvent): void {
    if (!isMain(event) || event.button !== LEFT) return;
    event.preventDefault();
    event.stopPropagation();
    // As with every click there. Until the file is found somebody may write already, and that is for the agent.
    if (event.type === 'mousedown') this._terminal.focus();
    if (event.type === 'click') void this._press(event);
  }

  /**
   * The library asks about a row when the mouse comes to it, and goes by that answer until the
   * mouse leaves it. When something else is written there meanwhile it has to leave the row for
   * a moment, before it hears where the mouse is now.
   */
  private _move(event: MouseEvent): void {
    if (this._forgets) return;
    this._mouse = event;
    const { row } = this._cellUnder(event);
    if (this._asked?.row !== row || this._asked.text === this._around(row)) return;
    const { top, height } = this._screen().getBoundingClientRect();
    const step = height / this._terminal.rows;
    this._forgets = true;
    this._screen().dispatchEvent(new MouseEvent('mousemove', { clientX: event.clientX, clientY: event.clientY - top < step ? event.clientY + step : event.clientY - step }));
    this._forgets = false;
  }

  /** Somebody may be quicker than the answer to what is under their mouse. */
  private async _press(event: MouseEvent): Promise<void> {
    const cell = this._cellUnder(event);
    const pointed = this._over ?? (await this._leadsIn(cell.row)).find(({ from, to }) => !isBefore(cell, from) && isBefore(cell, to));
    if (pointed !== undefined) this._follower.pressed(pointed, { x: event.clientX, y: event.clientY });
  }

  /**
   * The library looks for a link only at the sign where the mouse was when it asked. By the
   * time of the answer it may stand a little further in that row, so it moves to the next
   * sign and back. Only the library hears that, and not the agent.
   */
  private _moveAgain(): void {
    if (this._mouse === null) return;
    const { clientX, clientY } = this._mouse;
    const { width } = this._screen().getBoundingClientRect();
    const step = this._cellUnder(this._mouse).column > 0 ? -width / this._terminal.cols : width / this._terminal.cols;
    for (const x of [clientX + step, clientX]) this._screen().dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY }));
  }

  private _screen(): HTMLElement {
    return this._terminal.element?.querySelector<HTMLElement>('.xterm-screen') ?? document.body;
  }

  private _cellUnder({ clientX, clientY }: Pick<MouseEvent, 'clientX' | 'clientY'>): Cell {
    const { left, top, width, height } = this._screen().getBoundingClientRect();
    const { cols, rows, buffer } = this._terminal;
    return { row: buffer.active.viewportY + Math.floor((clientY - top) * rows / height), column: Math.floor((clientX - left) * cols / width) };
  }

  private _asLink({ from, to, ...pointed }: Lead): ILink {
    return {
      range: { start: { x: from.column + 1, y: from.row + 1 }, end: { x: to.column, y: to.row + 1 } },
      text: pointed.words,
      // Without Ctrl a click is for the agent, so the mouse does not promise anything.
      decorations: { underline: true, pointerCursor: false },
      activate: () => undefined,
      hover: () => { this._point(pointed); },
      leave: () => { this._point(null); },
    };
  }

  /** What an address leads to is sure. Of names the longest one that is on the disk is meant. One that is not there is only a guess: it has to look like the name of a file and stand in one row, or the next word would belong to it. */
  private async _leadsIn(row: number): Promise<readonly Lead[]> {
    const named = this._named(row);
    const files = await this._follower.find(named.map(({ words }) => words));
    const known = named.map((lead, place) => ({ ...lead, files: files[place] ?? [] }));
    const all = [...this._linked(row), ...known.filter((lead) => lead.files.length > 0), ...known.filter((lead) => lead.files.length === 0 && looksLikeAFile(lead.words) && lead.from.row === lead.to.row)];
    return all.reduce<readonly Lead[]>((before, lead) => (before.some((other) => meet(lead, other)) ? before : [...before, lead]), []);
  }

  /** What stands in a row and in those that may belong to it. */
  private _around(row: number): string {
    return Array.from({ length: AROUND + AROUND + 1 }, (_, place) => this._terminal.buffer.active.getLine(row - AROUND + place)?.translateToString(true) ?? '').join('\n');
  }

  /** The names of files that stand in this row, or begin above it or end below. */
  private _named(row: number): readonly Lead[] {
    const first = Math.max(0, row - AROUND);
    const rows = Array.from({ length: row + AROUND - first + 1 }, (_, place) => this._rowAt(first + place));
    const cellOf = ({ row: at, column }: Cell): Cell => ({ row: first + at, column: rows[at]?.columns[column] ?? 0 });
    return mentionsOn(rows.map(({ text }) => text))
      .filter(({ from, to }) => first + from.row <= row && row <= first + to.row)
      .map(({ path, line, from, to }) => ({ words: path, line, files: [], addresses: [], from: cellOf(from), to: cellOf(to) }));
  }

  /** What leads somewhere by an address: words of the picture, or an address that is written there itself. */
  private _linked(row: number): readonly Lead[] {
    const { active } = this._terminal.buffer;
    const isWrapped = (at: number): boolean => active.getLine(at)?.isWrapped ?? false;
    let [first, last] = [row, row];
    while (isWrapped(first)) first -= 1;
    while (isWrapped(last + 1)) last += 1;
    const rows = Array.from({ length: last - first + 1 }, (_, place) => ({ at: first + place, ...this._rowAt(first + place, first + place < last) }));
    const text = rows.map((one) => one.text).join('');
    const signs = rows.flatMap((one) => Array.from({ length: one.text.length }, (_, place) => ({ from: { row: one.at, column: one.columns[place] ?? 0 }, to: { row: one.at, column: one.columns[place + 1] ?? 0 } })));
    const lead = (at: number, words: string, addresses: readonly string[]): readonly Lead[] => {
      const [begin, end] = [signs[at], signs[at + words.length - 1]];
      return begin === undefined || end === undefined ? [] : [{ words, line: null, files: [], addresses, from: begin.from, to: end.to }];
    };
    const byWords = Map.groupBy(this._links, ({ words }) => words);
    return [
      ...[...byWords].toSorted(([one], [other]) => other.length - one.length).flatMap(([words, links]) => placesOf(words, text).flatMap((at) => lead(at, words, links.map(({ address }) => address)))),
      ...[...text.matchAll(ADDRESS_OF_THE_WEB)].flatMap(({ index, 0: written }) => { const address = written.replace(AFTER_AN_ADDRESS, ''); return lead(index, address, [address]); }),
    ];
  }

  /** The end of a row is empty, unless the text goes on in the next one. */
  private _rowAt(at: number, goesOn = false): Row {
    const line = this._terminal.buffer.active.getLine(at);
    const width = line?.length ?? 0;
    // After a sign that is two columns wide comes a cell without any width.
    const signs = Array.from({ length: width }, (_, column) => ({ column, cell: line?.getCell(column) })).filter(({ cell }) => cell?.getWidth() !== 0).map(({ column, cell }) => ({ column, sign: signOf(cell) }));
    const text = signs.map(({ sign }) => sign).join('');
    return { text: goesOn ? text : text.trimEnd(), columns: [...signs.flatMap(({ sign, column }) => Array.from({ length: sign.length }, () => column)), width] };
  }
}
