import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { eachOnce, wayTo } from '@gripterm/core';
import { here } from '../system/here';
import type { Reach } from './reach';

/** What `git diff` puts before a path. */
const SIDE = /^[ab]\//u;
/** An agent has left something out there. */
export const SHORTENED = '\u2026';

/** Where a name is looked for that somebody has written. */
export interface Around {
  /** The folder it is written from. */
  readonly folder: string;
  /** Other folders it may be written from. */
  readonly others: readonly string[];
  /** The folder in which the project of the terminal lies, and others may lie beside it. Null when nobody looks there. */
  readonly beside: string | null;
  readonly home: string;
  readonly reach: Reach;
  /** The folder of the texts an agent writes for the person; null when it has none. */
  readonly papers: () => Promise<string | null>;
}

/** When the file was written, or null when there is none that may be looked at. */
async function writtenAt(file: string, reach: Reach): Promise<number | null> {
  return await reach.allows(file) ? await stat(file).then((found) => (found.isFile() ? found.mtimeMs : null), () => null) : null;
}

async function firstOf(files: readonly string[], reach: Reach): Promise<string | null> {
  const times = await Promise.all(files.map(async (file) => await writtenAt(file, reach)));
  return files[times.findIndex((time) => time !== null)] ?? null;
}

/** An agent may show no more of the name of its own text than the end. The one that was written last is meant. */
async function amongPapers(shortened: string, { papers, reach }: Around): Promise<string | null> {
  const end = shortened.slice(shortened.lastIndexOf(SHORTENED) + 1).split(/[\\/]/u).at(-1) ?? '';
  const folder = end === '' ? null : await papers();
  if (folder === null || !await reach.allows(folder)) return null;
  const files = (await readdir(folder).catch(() => [])).filter((name) => name.endsWith(end)).map((name) => path.join(folder, name));
  const times = await Promise.all(files.map(async (file) => await writtenAt(file, reach) ?? 0));
  return files[times.indexOf(Math.max(...times))] ?? null;
}

/** The whole path, when somebody has written one; null when it begins somewhere they do not say. */
function wholePath(words: string, home: string): string | null {
  if (/^~[\\/]/u.test(words)) return path.join(home, words.slice(1));
  const written = here.asWritten(words);
  return path.isAbsolute(written) ? path.normalize(written) : null;
}

/** A name from the folder, with the side of a comparison before it or without. */
const placesIn = (folder: string, words: string): readonly string[] => (SIDE.test(words) ? [words, words.slice('a/'.length)] : [words]).map((way) => path.join(folder, way));

/** The words begin with a folder that lies there. A name alone says nothing of another project. */
const goesThrough = (folder: string, file: string): boolean => wayTo(folder, file)?.includes('/') === true;

/**
 * The files that may be meant by these words. A name that is not whole begins in the folder
 * it is written from. Only when it is not there it may be in one of the others, and several
 * of them may have it. When none has it, it may begin with the name of a project beside them.
 */
async function filesMeant(words: string, around: Around): Promise<readonly string[]> {
  const { folder, others, beside, home, reach } = around;
  const whole = wholePath(words, home);
  const sure = words.includes(SHORTENED) ? await amongPapers(words, around) : await firstOf(whole === null ? placesIn(folder, words) : [whole], reach);
  if (sure !== null) return [sure];
  if (whole !== null || words.includes(SHORTENED)) return [];
  const elsewhere = (await Promise.all(others.map(async (other) => await firstOf(placesIn(other, words), reach)))).filter((file) => file !== null);
  if (elsewhere.length > 0 || beside === null) return eachOnce(elsewhere);
  const neighbour = await firstOf(placesIn(beside, words).filter((file) => goesThrough(beside, file)), reach);
  return neighbour === null ? [] : [neighbour];
}

/** The same files, each by its one name. */
export const filesNamed = async (words: string, around: Around): Promise<readonly string[]> => eachOnce((await filesMeant(words, around)).map((file) => here.oneName(file)));

/** The one that is meant; null when nobody knows. */
export async function fileNamed(words: string, around: Around): Promise<string | null> {
  const [first = null, ...more] = await filesNamed(words, around);
  return more.length === 0 ? first : null;
}
