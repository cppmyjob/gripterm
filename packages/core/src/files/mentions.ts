/** A place in a text that may be the path of a file. Only the disk knows whether there is one. */
export interface Mention {
  readonly path: string;
  readonly line: number | null;
  /** Where it stands in the text, together with its line. */
  readonly from: number;
  readonly to: number;
}

/** What Windows forbids in a name, what somebody puts around a path, and the lines a terminal draws. */
const NEVER = '"\'`<>|*?:;,()[\\]{}\\u2018-\\u201F\\u2500-\\u259F';
const SIGN = `[^\\s${NEVER}]`;
/** A folder may be called [locale] or (shop), and a page of the web built from folders uses that. */
const BRACKETS = '(?:\\[[\\w.-]+\\]|\\([\\w.-]+\\))(?=[\\\\/])';
const ROOT_OF_WINDOWS = '[a-z]:[\\\\/]';
const ROOT = `(?:${ROOT_OF_WINDOWS}|~[\\\\/])`;
const ENDING = '\\.[a-z][a-z0-9]{0,9}';
/** Addresses are read over as a whole, or their ends would look like paths. So is a share of another computer. */
const ONE_WORD = new RegExp(`(?<address>[a-z][a-z0-9+.-]*://\\S+)|(?<share>\\\\\\\\\\S+)|(?<word>${ROOT}?(?:${SIGN}|${BRACKETS})+)`, 'giu');
/** On a Mac the root is only a stroke. Between two words it stands for `or`. */
const ROOT_OF_A_MAC = '(?<![^\\s"\'`(])/(?=[^\\s/])';
/** One that has a space in it begins at the root, or somebody has put it between quotes. No path is longer than that. */
const FROM_THE_ROOT = new RegExp(`(?:${ROOT_OF_WINDOWS}|~[\\\\/]|${ROOT_OF_A_MAC})[^${NEVER}\\r\\n]{1,260}`, 'giu');
const IN_QUOTES = /(["'`])([^"'`<>|*?:;\r\n]{1,260})\1/gu;
const ENDS = new RegExp(`${ENDING}(?=\\s|$)`, 'giu');
const HAS_ENDING = new RegExp(`[^\\\\/.]${ENDING}$`, 'iu');
const HAS_FOLDER = /[^\\/][\\/][^\\/]/u;
/** What a compiler puts after a path, or somebody who means several lines. */
const LINE = /^(?::(\d+)(?:[:-]\d+)?|\((\d+)(?:,\s?\d+)?\))/u;
const LINE_IN_WORDS = /^["'`]?,? line (\d+)/u;
const GOES_ON = new RegExp(`${SIGN}$`, 'u');
const LINE_INSIDE = /#L(\d+)(?:-L?\d+)?$/u;
/** Longer than any name somebody would write into a sentence. */
const MOST_ENDS = 4;
/** So many lines the path of one file may take in a narrow terminal. */
const MOST_LINES = 6;

/** It ends as the name of a file does. A folder alone may be two words with a stroke between them. */
export const looksLikeAFile = (path: string): boolean => HAS_ENDING.test(path);
const looksLikePath = (path: string): boolean => HAS_FOLDER.test(path) || looksLikeAFile(path);

/** The line that is named after a path, and how many signs of that belong to it. */
function lineAfter(text: string): { readonly line: number | null; readonly signs: number } {
  const [signs = '', one, other] = LINE.exec(text) ?? [];
  const line = one ?? other ?? LINE_IN_WORDS.exec(text)?.[1];
  return { line: line === undefined ? null : Number(line), signs: signs.length };
}

/** The path with the line that is named after it, when there is one. */
function mentionAt(text: string, from: number, written: string): Mention | null {
  // The end of a sentence is not the end of a name.
  const whole = written.replace(/[.!\u2026]+$/u, '');
  const to = from + whole.length;
  const inside = LINE_INSIDE.exec(whole);
  const path = inside === null ? whole : whole.slice(0, inside.index);
  if (!looksLikePath(path)) return null;
  if (inside !== null) return { path, line: Number(inside[1]), from, to };
  const { line, signs } = lineAfter(text.slice(to));
  return { path, line, from, to: to + signs };
}

const ON_THIS_COMPUTER = /^file:\/{2,3}(?=\/|[a-z]:)/iu;
/** An address with a program before it, or of another computer. Before one letter it is a drive. */
const ELSEWHERE = /^(?:[a-z][a-z\d+.-]+:|[\\/]{2})/iu;

/** The file a link leads to, as its address names it; null when it leads somewhere else. */
export function placeIn(address: string): Pick<Mention, 'line' | 'path'> | null {
  const here = address.replace(ON_THIS_COMPUTER, '');
  if (ELSEWHERE.test(here)) return null;
  const [written = '', part = ''] = here.split('#');
  try {
    const path = decodeURIComponent(written);
    const line = LINE_INSIDE.exec(`#${part}`)?.[1];
    // Some letters of an address may be written as numbers, also those at its beginning.
    return path === '' || ELSEWHERE.test(path) ? null : { path, line: line === undefined ? null : Number(line) };
  } catch {
    return null;
  }
}

/** In a text nobody says where an address ends, so what somebody has put around it does not belong to it. */
function fromAddress({ index, 0: written }: RegExpExecArray): Mention | null {
  const address = written.replace(/[)\]"'`.,]+$/u, '');
  const place = ON_THIS_COMPUTER.test(address) ? placeIn(address) : null;
  return place === null ? null : { ...place, from: index, to: index + address.length };
}

/** Where a name with spaces ends nobody can see, so every end that is possible is one of them. */
function withSpaces(text: string): readonly (Mention | null)[] {
  const places = [
    ...[...text.matchAll(FROM_THE_ROOT)].map(({ index, 0: written }) => ({ index, written })),
    ...[...text.matchAll(IN_QUOTES)].map(({ index, 2: written = '' }) => ({ index: index + 1, written })),
  ];
  return places.flatMap(({ index, written }) =>
    [...written.matchAll(ENDS)].slice(0, MOST_ENDS).filter(({ index: end }) => written.slice(0, end).includes(' ')).map(({ index: end, 0: ending }) => mentionAt(text, index, written.slice(0, end + ending.length))));
}

/**
 * Every place of a text that may be a path. Of those that begin at the same place
 * the longest comes first: the first one that is on the disk is the one that was meant.
 */
export function mentionsIn(text: string): readonly Mention[] {
  const words = [...text.matchAll(ONE_WORD)].map((found) => {
    const { address, word } = found.groups ?? {};
    if (address !== undefined) return fromAddress(found);
    return word === undefined ? null : mentionAt(text, found.index, word);
  });
  return [...withSpaces(text), ...words].filter((mention) => mention !== null).sort((one, other) => one.from - other.from || other.to - one.to);
}

/** A sign on a screen, counted from the top and from the left. */
interface Spot {
  readonly row: number;
  readonly column: number;
}

/** The same on a screen. `to` is the place after its last sign. */
export interface Shown extends Pick<Mention, 'line' | 'path'> {
  readonly from: Spot;
  readonly to: Spot;
}

/** Those that begin in this row and end in one below it. Somebody has broken them where a line was full, or before that at a hyphen, and nothing says so. */
function brokenFrom(row: number, lines: readonly string[]): readonly Shown[] {
  const found: Shown[] = [];
  let text = (lines[row] ?? '').trimEnd();
  const first = text.length;
  for (let below = row + 1; below < row + MOST_LINES && below < lines.length && GOES_ON.test(text); below += 1) {
    const line = lines[below] ?? '';
    const [begins, indent] = [text.length, line.length - line.trimStart().length];
    text += line.trim();
    for (const { path, line: named, from, to } of mentionsIn(text)) {
      if (from < first && to > begins) found.push({ path, line: named, from: { row, column: from }, to: { row: below, column: to - begins + indent } });
    }
    if (!/^\S+$/u.test(line.trim())) break;
  }
  return found;
}

/** Every place of a screen that may be a path, as it is read. A long one may be there in several lengths, and the disk knows which of them it is. */
export const mentionsOn = (lines: readonly string[]): readonly Shown[] => lines.flatMap((line, row) => [
  ...mentionsIn(line).map(({ from, to, ...rest }) => ({ ...rest, from: { row, column: from }, to: { row, column: to } })),
  ...brokenFrom(row, lines),
]);
