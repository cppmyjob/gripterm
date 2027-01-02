import { likelyLetters } from '@gripterm/core';

/** Nobody writes so many words about one thing. */
const LARGEST = 300_000;
const NO_TEXT = 'Nobody can read this as a text.';
/** With these two bytes a file says itself in which letters it is written. */
const MARKS: Readonly<Partial<Record<string, string>>> = { fffe: 'utf-16le', feff: 'utf-16be' };
const HEX = 16;

/** In the letters of today, or in those the file says it has, or in the likely ones of an old program. Null for what is no text, a picture for example: no text has a zero in it. */
function textOf(bytes: ArrayBuffer, locale: string): string | null {
  const all = new Uint8Array(bytes);
  const mark = MARKS[[...all.slice(0, 2)].map((byte) => byte.toString(HEX)).join('')];
  if (mark === undefined && all.includes(0)) return null;
  try {
    return new TextDecoder(mark ?? 'utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(likelyLetters(locale)).decode(bytes);
  }
}

interface Read {
  /** The name of the file without its ending. */
  readonly called: string;
  readonly text: string;
}
/** A file that somebody has chosen or let go in the window, or why nobody can read it. */
export async function readBrought(file: File, tooLarge: string): Promise<Read | { readonly why: string }> {
  if (file.size > LARGEST) return { why: tooLarge };
  const text = await file.arrayBuffer().then((bytes) => textOf(bytes, navigator.language), () => null);
  return text === null ? { why: NO_TEXT } : { text, called: file.name.replace(/\.[^.]+$/u, '') };
}
