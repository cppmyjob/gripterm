import { constants } from 'node:fs';
import { type FileHandle, open } from 'node:fs/promises';
import type { Letters, NotNow } from '@gripterm/core';
import type { Draft, TextFile } from '@gripterm/protocol';
import { NOT_THERE, WOULD_BE_LOST, bytesOf, stampOf, textFileOf, whyNotFile } from './read-file';
import { decode, encode, withEnds } from './text';

/** Nobody else can open the file meanwhile. Node knows the way and has no name for it (libuv, UV_FS_O_EXLOCK). */
const EXCLUSIVE_BIT = 28;
const ALONE = process.platform === 'win32' ? 2 ** EXCLUSIVE_BIT : 0;
const TRIES = 5;
const FIRST_PAUSE_MS = 10;
const LONGER = 3;

/** Whoever reads the file is usually done in a moment. With one that keeps it open nobody can compare and write at once, so then nothing is written. */
async function openAlone(file: string): Promise<FileHandle> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await open(file, constants.O_RDWR | ALONE);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EBUSY' || attempt === TRIES) throw error;
      await new Promise((resolve) => { setTimeout(resolve, FIRST_PAUSE_MS * LONGER ** (attempt - 1)); });
    }
  }
}

async function put(handle: FileHandle, bytes: Buffer): Promise<void> {
  for (let done = 0; done < bytes.length;) done += (await handle.write(bytes, done, bytes.length - done, done)).bytesWritten;
  await handle.truncate(bytes.length);
  await handle.sync();
}

/** Written over in its place: a new file under the old name would lose the rights the old one had. When the disk refuses halfway the old text goes back. */
async function writeOver(handle: FileHandle, before: Buffer, after: Buffer): Promise<void> {
  try {
    await put(handle, after);
  } catch (error) {
    await put(handle, before).catch(() => { throw new Error('The disk has refused in the middle, and the old text could not be put back. Look at the file before you go on.'); });
    throw error;
  }
}

const CAN_BE_SEEN = /^[\p{L}\p{N}\p{P}\p{S}]/u;
const HEX = 16;
const SIGNS_OF_A_NUMBER = 4;
const numberOf = (sign: string): string => `U+${(sign.codePointAt(0) ?? 0).toString(HEX).toUpperCase().padStart(SIGNS_OF_A_NUMBER, '0')}`;

/** The first sign that has no place there: the person has to find it among thousands. */
function notInTheseLetters(text: string, letters: Letters): NotNow {
  const sign = [...new Set(text)].find((one) => encode(one, letters) === null) ?? '';
  return { refused: `${CAN_BE_SEEN.test(sign) ? `“${sign}”` : numberOf(sign)} is not among the letters this file is written in (${letters.name}). Nothing was saved.` };
}

/** The new stamp; null when somebody has written into the file since the person has seen it. */
async function writeInto(handle: FileHandle, { text, stamp, letters, insists }: Draft, locale: string): Promise<NotNow | string | null> {
  const before = await handle.readFile();
  const read = stampOf(before) === stamp ? decode(before, locale, letters.name) : null;
  if (read === null) return null;
  if (!read.exact && insists === undefined) return { refused: WOULD_BE_LOST };
  const after = encode(withEnds(read.text, text), letters);
  if (after === null) return notInTheseLetters(text, letters);
  await writeOver(handle, before, after);
  return stampOf(after);
}

/** Only where there is no file: one that has appeared meanwhile is not written over. */
async function writeNew({ path: file, text, letters }: Draft): Promise<NotNow | string | null> {
  const bytes = encode(text.replaceAll('\n', letters.ends ?? '\n'), letters);
  if (bytes === null) return notInTheseLetters(text, letters);
  const handle = await open(file, 'wx').catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null;
    throw error;
  });
  if (handle === null) return null;
  await put(handle, bytes).finally(async () => { await handle.close(); });
  return stampOf(bytes);
}

async function writeExisting(draft: Draft, locale: string): Promise<NotNow | string | null> {
  const handle = await openAlone(draft.path).catch((error: unknown) => {
    // It is gone, and the person decides whether it is to be there again.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  });
  return handle === null ? null : await writeInto(handle, draft, locale).finally(async () => { await handle.close(); });
}

/** What is there now, for somebody who has not seen it yet. When the file does not say in which letters it is written, they are still the ones the person knows. */
async function readAgain({ path: file, letters }: Draft, bytes: Buffer, locale: string): Promise<NotNow | { readonly stamp: null; readonly now: TextFile }> {
  const read = await textFileOf(file, bytes, { locale, letters: null });
  const now = read?.guessed === true ? await textFileOf(file, bytes, { locale, letters: letters.name }) : read;
  return now === null ? { refused: 'This file is no text any more. Nothing was saved.' } : { stamp: null, now };
}

/** Saves a text over the one with this stamp, and over no other: then nothing is written, and the one that is there comes back. */
export async function saveFile(draft: Draft, locale: string): Promise<NotNow | { readonly stamp: string | null; readonly now: TextFile | null }> {
  try {
    const stamp = draft.stamp === null ? await writeNew(draft) : await writeExisting(draft, locale);
    if (stamp !== null) return typeof stamp === 'string' ? { stamp, now: null } : stamp;
    const there = await bytesOf(draft.path);
    if (!('refused' in there)) return await readAgain(draft, there, locale);
    return there.refused === NOT_THERE ? { stamp: null, now: null } : there;
  } catch (error) {
    return { refused: whyNotFile(error) };
  }
}
