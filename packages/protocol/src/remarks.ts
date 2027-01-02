import type { Remark, SentRemarks } from '@gripterm/core';
import { type Check, count, listOf, record, text, word } from './shape';

/** What the person has written about places in one file and not sent yet. */
export interface RemarkedFile {
  readonly path: string;
  readonly remarks: readonly Remark[];
}
export const remarkedFields = { path: text, remarks: listOf(record<Remark>({ id: count, from: count, to: count, lines: listOf(text), quote: text, skips: count, words: text })) };
export const isRemarkedFile = record<RemarkedFile>(remarkedFields);

/** All there are, in all files: when a page comes, and whenever others are there than before. */
export interface RemarksLetter {
  readonly kind: 'remarks';
  readonly files: readonly RemarkedFile[];
}
export const isRemarksLetter: Check<RemarksLetter> = record<RemarksLetter>({ kind: word('remarks'), files: listOf(isRemarkedFile) });

/** Those that a message has in it. */
export const isSentRemarks = record<SentRemarks>({ path: text, ids: listOf(count), words: text });
