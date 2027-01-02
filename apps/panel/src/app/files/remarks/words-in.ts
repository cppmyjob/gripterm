import type { Remark } from '@gripterm/core';

/** What the person has marked in a text. */
export type Marked = Pick<Remark, 'from' | 'lines' | 'quote' | 'skips' | 'to'>;
/** And where that ends on the screen. */
export interface OnTheScreen {
  readonly marked: Marked;
  readonly beside: DOMRect;
  /** In that row nothing is written any more from here on. */
  readonly free: number;
}

/** Without any blanks. In a document the same words stand in other rows than in its file, and between two pieces of it there is nothing at all. */
export const dense = (words: string): string => words.replaceAll(/\s+/gu, '');
export const isBlank = (sign: string): boolean => /\s/u.test(sign);

/** How often the same words begin before this place. */
export function timesBefore(text: string, words: string, place: number): number {
  let times = 0;
  for (let at = text.indexOf(words); at !== -1 && at < place; at = text.indexOf(words, at + 1)) times += 1;
  return times;
}

/** The first and the last sign of what was marked, in a text without blanks. When nobody finds it there it is all of the text: a document does not show every sign of its file. */
export function spanOf(text: string, { quote, skips }: Pick<Marked, 'quote' | 'skips'>): readonly [first: number, last: number] | null {
  if (text === '') return null;
  const words = dense(quote);
  let at = text.indexOf(words);
  for (let skip = 0; skip < skips && at !== -1; skip += 1) at = text.indexOf(words, at + 1);
  return at === -1 ? [0, text.length - 1] : [at, at + words.length - 1];
}
