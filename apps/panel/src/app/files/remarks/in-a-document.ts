import type { Lying } from '@gripterm/core';
import { type Lines, markedLines } from '../lines';
import type { Placed } from './remarks';
import { type Marked, type OnTheScreen, dense, isBlank, spanOf, timesBefore } from './words-in';

/** The names under which the browser draws a line below words. It draws over the text, and nothing of the document is another one for that. */
const NOTED = 'g-remark';
const BEGUN = 'g-remark-begun';
/** From the left edge of the text to the number beside it, and from one number to the next below it. */
const BESIDE = 38;
const BELOW = 22;

interface Piece {
  readonly piece: HTMLElement;
  /** The line it begins in, counted from one. */
  readonly line: number;
}
const piecesOf = (document: Element): readonly Piece[] => [...document.querySelectorAll<HTMLElement>('[data-line]')].map((piece) => ({ piece, line: Number(piece.dataset.line) + 1 }));

/** Those that have something of these lines in them. When none begins there it is the last one before. */
function piecesIn(document: Element, { from, to }: Lying): readonly HTMLElement[] {
  const all = piecesOf(document);
  const first = all.findLastIndex(({ line }) => line <= from);
  return all.slice(Math.max(0, first)).filter(({ line }, place) => place === 0 || line <= to).map(({ piece }) => piece);
}

/** A sign that is no blank, and where it stands. */
interface Sign {
  readonly node: Text;
  readonly at: number;
}
/** All of them in these pieces, each once: one piece may lie in another. */
function signsIn(pieces: readonly HTMLElement[]): readonly Sign[] {
  const nodes = new Set<Text>();
  for (const piece of pieces) {
    const texts = piece.ownerDocument.createTreeWalker(piece, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) nodes.add(texts.currentNode as Text);
  }
  return [...nodes].flatMap((node) => [...Array.from({ length: node.data.length }).keys()].filter((at) => !isBlank(node.data.charAt(at))).map((at) => ({ node, at })));
}
const textOf = (signs: readonly Sign[]): string => signs.map(({ node, at }) => node.data.charAt(at)).join('');

/** What was marked there, as the browser marks it. */
function rangeOf(pieces: readonly HTMLElement[], marked: Pick<Marked, 'quote' | 'skips'>): Range | null {
  const signs = signsIn(pieces);
  const [first, last] = spanOf(textOf(signs), marked)?.map((at) => signs[at]) ?? [];
  if (first === undefined || last === undefined) return null;
  const range = first.node.ownerDocument.createRange();
  range.setStart(first.node, first.at);
  range.setEnd(last.node, last.at + 1);
  return range;
}

/** All lines from the piece where something begins to the end of the one where it ends. */
function linesFrom(document: Element, [first, last]: Lines, text: readonly string[]): Lying {
  const next = Math.min(...piecesOf(document).map(({ line }) => line).filter((line) => line > last), text.length + 1);
  const end = text.slice(0, next - 1).findLastIndex((line) => line.trim() !== '') + 1;
  return { from: first, to: Math.max(last, end) };
}

/** What the person has marked in this document; null when that is nothing. `text` is what it is drawn from. */
export function markedIn(document: HTMLElement, text: string): OnTheScreen | null {
  const [lines, selection] = [markedLines(document), document.ownerDocument.getSelection()];
  const quote = selection?.toString().trim() ?? '';
  if (lines === null || selection === null || quote === '') return null;
  const all = text.split('\n');
  const { from, to } = linesFrom(document, lines, all);
  const pieces = piecesIn(document, { from, to });
  const range = selection.getRangeAt(0);
  const before = range.cloneRange();
  before.setStartBefore(pieces[0] ?? document);
  before.setEnd(range.startContainer, range.startOffset);
  const skips = timesBefore(textOf(signsIn(pieces)), dense(quote), dense(before.toString()).length);
  const beside = [...range.getClientRects()].at(-1) ?? range.getBoundingClientRect();
  return { marked: { from, to, lines: all.slice(from - 1, to), quote, skips }, beside, free: endOfTheRow(range, pieces.at(-1) ?? document, beside) };
}

/** Where the last word of the row stands in which something ends. */
function endOfTheRow({ endContainer, endOffset }: Range, piece: Element, { top, bottom, right }: DOMRect): number {
  const rest = piece.ownerDocument.createRange();
  rest.setStart(endContainer, endOffset);
  rest.setEndAfter(piece.lastChild ?? piece);
  const isInIt = (one: DOMRect): boolean => one.top < bottom && one.bottom > top;
  return Math.max(right, ...[...rest.getClientRects()].filter(isInIt).map((one) => one.right));
}

/** Where one of them lies in the document that is drawn there. */
export interface Drawn {
  readonly placed: Placed;
  /** Null when somebody has changed that place. */
  readonly range: Range | null;
}

interface Draws {
  readonly all: readonly Placed[];
  /** What the person writes about now. They see which words that are while the keyboard is somewhere else. */
  readonly begun: Marked | null;
  /** How large everything is but the terminals. The points of the screen do not know of that. */
  readonly scale: number;
  /** Somebody has pressed the number of one. */
  readonly looks: (id: number, beside: DOMRect) => void;
}

/** The number of one, with what the person has said there. */
function numberOf(document: Document, { remark: { id, words }, lies, number }: Placed, looks: Draws['looks']): HTMLElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.remark = `${id}`;
  button.className = lies === null ? 'remark-no changed' : 'remark-no';
  button.textContent = `${number}`;
  button.title = lies === null ? `${words}\n\nThis place has changed since` : words;
  button.setAttribute('aria-label', `Note ${number}: ${words}`);
  button.addEventListener('click', () => { looks(id, button.getBoundingClientRect()); });
  return button;
}

/** They go with the text when somebody scrolls, and lie over it: no piece of the document moves for them. */
function drawNumbers(document: HTMLElement, drawn: readonly Drawn[], { scale, looks }: Pick<Draws, 'looks' | 'scale'>): void {
  const numbers = document.ownerDocument.createElement('div');
  numbers.className = 'remark-nos';
  const edgeOf = (one: Element): number => one.getBoundingClientRect().left;
  const text = edgeOf(document.firstElementChild ?? document);
  document.append(numbers);
  const origin = numbers.getBoundingClientRect();
  const left = Math.max((edgeOf(document) - origin.left) / scale + 1, (text - origin.left) / scale - BESIDE);
  let free = -Infinity;
  for (const { placed, range } of drawn) {
    const beside = (range ?? piecesIn(document, placed.remark)[0])?.getClientRects()[0] ?? origin;
    const top = Math.max(free, (beside.top - origin.top) / scale);
    const number = numberOf(document.ownerDocument, placed, looks);
    number.style.left = `${left}px`;
    number.style.top = `${top}px`;
    numbers.append(number);
    free = top + BELOW;
  }
}

/** Draws all of them: a line below the words, and a number beside each. */
export function drawRemarks(document: HTMLElement, { all, begun, scale, looks }: Draws): readonly Drawn[] {
  const rangeIn = (place: Lying, marked: Pick<Marked, 'quote' | 'skips'>): Range | null => rangeOf(piecesIn(document, place), marked);
  const drawn = all.map((placed) => ({ placed, range: placed.lies === null ? null : rangeIn(placed.lies, placed.remark) }));
  const below = (name: string, ranges: readonly (Range | null)[]): void => { CSS.highlights.set(name, new Highlight(...ranges.flatMap((range) => range ?? []))); };
  below(NOTED, drawn.map(({ range }) => range));
  below(BEGUN, [begun === null ? null : rangeIn(begun, begun)]);
  document.querySelector(':scope > .remark-nos')?.remove();
  if (drawn.length > 0) drawNumbers(document, drawn, { scale, looks });
  return drawn;
}

/** Nothing of them is seen any more. */
export function wipeRemarks(): void {
  for (const name of [NOTED, BEGUN]) CSS.highlights.delete(name);
}

/** The one whose words lie at this point of the screen. */
export const remarkAt = (drawn: readonly Drawn[], { clientX: x, clientY: y }: MouseEvent): Drawn | undefined => drawn.find(({ range }) => [...range?.getClientRects() ?? []].some(({ left, right, top, bottom }) => x >= left && x <= right && y >= top && y <= bottom));
