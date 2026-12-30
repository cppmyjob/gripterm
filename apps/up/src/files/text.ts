import { type Letters, type LettersName, likelyLetters } from '@gripterm/core';

const MARK = '\uFEFF';
/** A program, a picture or an archive has an empty byte near its beginning, and a text has none. */
const LOOKED_AT = 8000;
const BYTES = 256;
const ANY_SIGN = 65_536;
/** A sign that these letters do not have. The library writes the same one for bytes that say nothing. */
const NONE = -1;
const UNREADABLE = '\uFFFD';
/** Where the first and the second byte of a pair may lie in the letters of the Far East. */
const PAIRS = { first: 0x81, second: 0x30, last: 0xFE };
const IN_PAIRS: ReadonlySet<LettersName> = new Set(['big5', 'euc-jp', 'euc-kr', 'gbk', 'shift_jis']);

/** Bytes for the letters of today. */
const WRITES: Readonly<Partial<Record<LettersName, (text: string) => Buffer>>> = {
  'utf-8': (text) => Buffer.from(text),
  'utf-16le': (text) => Buffer.from(text, 'utf16le'),
  'utf-16be': (text) => Buffer.from(text, 'utf16le').swap16(),
};
/** Those that can say by a mark that it is them. */
const MARKS = (['utf-8', 'utf-16le', 'utf-16be'] as const).map((name) => ({ name, mark: WRITES[name]?.(MARK) ?? Buffer.alloc(0) }));

const beginsWith = (bytes: Buffer, mark: Buffer): boolean => bytes.subarray(0, mark.length).equals(mark);

/** For every sign its one byte or its two as one number. The table that reads is the one that writes. */
function tableOf(name: LettersName): Int32Array {
  const table = new Int32Array(ANY_SIGN).fill(NONE);
  const reader = new TextDecoder(name);
  const learn = (bytes: readonly number[], number: number): void => {
    const sign = reader.decode(Uint8Array.from(bytes));
    if (sign.length === 1 && sign !== UNREADABLE && table[sign.charCodeAt(0)] === NONE) table[sign.charCodeAt(0)] = number;
  };
  for (let byte = 0; byte < BYTES; byte += 1) learn([byte], byte);
  if (!IN_PAIRS.has(name)) return table;
  for (let first = PAIRS.first; first <= PAIRS.last; first += 1) {
    for (let second = PAIRS.second; second <= PAIRS.last; second += 1) learn([first, second], first * BYTES + second);
  }
  return table;
}

const tables = new Map<LettersName, Int32Array>();

function byTable(text: string, name: LettersName): Buffer | null {
  const table = tables.get(name) ?? tableOf(name);
  tables.set(name, table);
  const bytes = Buffer.allocUnsafe(text.length * 2);
  let length = 0;
  for (let at = 0; at < text.length; at += 1) {
    const number = table[text.charCodeAt(at)] ?? NONE;
    if (number === NONE) return null;
    if (number >= BYTES) length = bytes.writeUInt8(Math.floor(number / BYTES), length);
    length = bytes.writeUInt8(number % BYTES, length);
  }
  return bytes.subarray(0, length);
}

/** The bytes for this text, or null when it has a sign that these letters do not have. */
export function encode(text: string, { name, marked }: Letters): Buffer | null {
  return WRITES[name]?.(marked ? `${MARK}${text}` : text) ?? byTable(text, name);
}

export interface Decoded {
  readonly text: string;
  readonly letters: Letters;
  /** Neither the file says in which letters it is written nor the person. */
  readonly guessed: boolean;
  /** Written back it would be the same file. */
  readonly exact: boolean;
}

function strictly(bytes: Buffer): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Together with how most of the lines end. */
function withItsEnds(text: string, letters: Letters): Letters {
  const usual = usualEnd(linesOf(text));
  return usual === '\r' || usual === '\r\n' ? { ...letters, ends: usual } : letters;
}

function readAs(bytes: Buffer, name: LettersName, guessed: boolean): Decoded {
  const mark = MARKS.find((one) => one.name === name && beginsWith(bytes, one.mark))?.mark;
  const letters = { name, marked: mark !== undefined };
  const text = new TextDecoder(name, { ignoreBOM: true }).decode(bytes.subarray(mark?.length ?? 0));
  return { text, letters: withItsEnds(text, letters), guessed, exact: encode(text, letters)?.equals(bytes) ?? false };
}

/** The text in these bytes, or null when there is none. The person may know better in which letters it is written. */
export function decode(bytes: Buffer, locale: string, chosen: LettersName | null = null): Decoded | null {
  if (chosen !== null) return readAs(bytes, chosen, false);
  const says = MARKS.find(({ mark }) => beginsWith(bytes, mark));
  if (says !== undefined) return readAs(bytes, says.name, false);
  if (bytes.subarray(0, LOOKED_AT).includes(0)) return null;
  const text = strictly(bytes);
  return text === null ? readAs(bytes, likelyLetters(locale), true) : { text, letters: withItsEnds(text, { name: 'utf-8', marked: false }), guessed: false, exact: true };
}

/** From there on the letters of today and all others differ. */
const FIRST_SPECIAL = 0x80;
/** The person has said the letters of an earlier text of this file. This one counts for more when it says them itself: by a mark, or by signs that make sense only in the letters of today. */
export function decodeAnother(bytes: Buffer, locale: string, said: LettersName | null): Decoded | null {
  const read = decode(bytes, locale);
  if (read === null || said === null) return read;
  const saysItself = !read.guessed && bytes.some((byte) => byte >= FIRST_SPECIAL);
  return saysItself ? read : decode(bytes, locale, said);
}

const END = /\r\n?|\n/gu;

export const plainEnds = (text: string): string => text.replace(END, '\n');

/** Each line with what it ends with. Only the last one ends with nothing. */
function linesOf(text: string): readonly { readonly text: string; readonly end: string }[] {
  const ends = [...text.matchAll(END), { 0: '', index: text.length }];
  return ends.map(({ 0: end, index }, line) => {
    const before = ends[line - 1];
    return { text: text.slice(before === undefined ? 0 : before.index + before[0].length, index), end };
  });
}

/** The end most lines have. */
function usualEnd(lines: readonly { readonly end: string }[]): string {
  const times = Map.groupBy(lines.filter(({ end }) => end !== ''), ({ end }) => end);
  return [...times].sort(([, one], [, other]) => other.length - one.length)[0]?.[0] ?? '\n';
}

/**
 * The new text with the ends its lines had on the disk. A file with several kinds of
 * them keeps each where it was, or a change of one word would look like a change of
 * the whole file.
 */
export function withEnds(before: string, now: string): string {
  const old = linesOf(before);
  const lines = now.split('\n');
  const most = Math.min(old.length, lines.length);
  const usual = usualEnd(old);
  let above = 0;
  while (above < most && old[above]?.text === lines[above]) above += 1;
  let below = 0;
  while (below < most - above && old.at(-1 - below)?.text === lines.at(-1 - below)) below += 1;
  const moved = lines.length - old.length;
  const endOf = (line: number): string => {
    // What lies between is new, unless there are as many lines as before: then each of them was only written over.
    const was = line < above || moved === 0 ? line : line - moved;
    const known = line < above || moved === 0 || line >= lines.length - below;
    const end = known ? old[was]?.end : undefined;
    return end === undefined || end === '' ? usual : end;
  };
  return lines.map((text, line) => (line === lines.length - 1 ? text : `${text}${endOf(line)}`)).join('');
}
