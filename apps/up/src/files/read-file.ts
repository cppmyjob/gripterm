import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, readFile, stat } from 'node:fs/promises';
import type { LettersName, NotNow } from '@gripterm/core';
import type { Picture, TextFile } from '@gripterm/protocol';
import { here } from '../system/here';
import { pictureIn } from './picture';
import { type Decoded, decode, decodeAnother, plainEnds } from './text';

/** Beyond that it is a log or something a program has made, and nobody reads it whole. */
export const MOST_OF_A_TEXT = 5_242_880;
const MOST_OF_A_PICTURE = 10_485_760;
const MEGABYTE = 1_048_576;
const STAMP_LENGTH = 32;

/** Of the bytes and not of the time: one write after the other may have the same time. */
export const stampOf = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex').slice(0, STAMP_LENGTH);

export const NOT_THERE = 'This file is not there any more.';

/** What the system means by its word for a refusal; null when nobody here knows that one. */
export function meaningOf(code: string | undefined): string | null {
  if (code === 'ENOENT' || code === 'ENOTDIR') return NOT_THERE;
  if (code === 'EPERM' || code === 'EACCES') return here.says.mayNotOpen;
  return code === 'EBUSY' ? 'Another program holds this file. Try again in a moment.' : null;
}

/** Why the system has refused, in words for the person. */
export function whyNotFile(error: unknown): string {
  const { code, message } = error as NodeJS.ErrnoException;
  return meaningOf(code) ?? message;
}

/** Written back in these letters it would be another file. */
export const WOULD_BE_LOST = 'Some of its signs say nothing in these letters and would be lost. Choose other letters to change the file.';

const tooLarge = (size: number): NotNow => ({ refused: `This file has ${(size / MEGABYTE).toFixed(1)} MB. A text is opened here up to 5 MB, and a picture up to 10 MB.` });

/** The bytes of a file, or why it is not opened here. */
export async function bytesOf(file: string): Promise<Buffer | NotNow> {
  try {
    const found = await stat(file);
    if (found.isDirectory()) return { refused: 'This is a folder.' };
    if (!found.isFile()) return { refused: 'This is no file somebody could read.' };
    return found.size > MOST_OF_A_PICTURE ? tooLarge(found.size) : await readFile(file);
  } catch (error) {
    return { refused: whyNotFile(error) };
  }
}

async function whyLocked(file: string, { exact }: Decoded): Promise<string | null> {
  if (await access(file, constants.W_OK).then(() => false, () => true)) return 'This file is locked against writing.';
  return exact ? null : WOULD_BE_LOST;
}

/** A text as somebody reads it, or null when there is none in these bytes. */
export async function textFileOf(file: string, bytes: Buffer, { locale, letters, ofEarlier = false }: InWhich): Promise<TextFile | null> {
  const read = ofEarlier ? decodeAnother(bytes, locale, letters) : decode(bytes, locale, letters);
  if (read === null) return null;
  return { path: file, text: plainEnds(read.text), stamp: stampOf(bytes), letters: read.letters, guessed: read.guessed, locked: await whyLocked(file, read) };
}

/** The person may have said in which letters it is written, and their language is for old files that do not say it. */
interface InWhich {
  readonly letters: LettersName | null;
  /** They have said it of an earlier text of this file. */
  readonly ofEarlier?: boolean | undefined;
  readonly locale: string;
}
interface How extends InWhich {
  /** The stamp of what the page has. */
  readonly known: string | null;
}

/** What somebody sees in these bytes: a text or a picture. */
export async function seenIn(file: string, bytes: Buffer, how: InWhich): Promise<NotNow | { readonly file: TextFile | null; readonly picture: Picture | null }> {
  const picture = pictureIn(bytes);
  if (bytes.length > (picture === null ? MOST_OF_A_TEXT : MOST_OF_A_PICTURE)) return tooLarge(bytes.length);
  if (picture !== null) return { file: null, picture: { ...picture, stamp: stampOf(bytes) } };
  const text = await textFileOf(file, bytes, how);
  return text === null ? { refused: 'This is neither a text nor a picture.' } : { file: text, picture: null };
}

/** What somebody sees when they open a file: a text or a picture. Neither of them when it is still the one they know, or when nothing is there. */
export async function readSomething(file: string, { known, ...how }: How): Promise<NotNow | { readonly isThere: boolean; readonly file: TextFile | null; readonly picture: Picture | null }> {
  const bytes = await bytesOf(file);
  if ('refused' in bytes) return bytes.refused === NOT_THERE ? { isThere: false, file: null, picture: null } : bytes;
  if (stampOf(bytes) === known) return { isThere: true, file: null, picture: null };
  const seen = await seenIn(file, bytes, how);
  return 'refused' in seen ? seen : { isThere: true, ...seen };
}
