import path from 'node:path';
import { wayTo } from '@gripterm/core';

/** To look there is to call another computer: the Mac connects to it by the look alone. */
const OF_OTHERS = ['/net', '/Network', '/home'];
/** Reading one of these would wait for somebody who never comes. */
const DEVICES = '/dev';
const A_DISK = /^\/Volumes\/[^/]+/u;

export const isWhole = (folder: string): boolean => path.posix.isAbsolute(folder);
/** Every program on a Mac writes a path in the same way. */
export const asWritten = (words: string): string => words;
/** A disk that was plugged in or belongs to another computer. The one of the Mac itself always answers. */
export const diskOf = (file: string): string | null => A_DISK.exec(file)?.[0] ?? null;

/** Many of them come out of a text an agent has printed, and it may have that text from anywhere. So a place of another computer counts only when the person has chosen a folder there. */
export function mayLookAt(file: string, chosen: readonly string[]): boolean {
  if (!isWhole(file) || file.includes('\0') || wayTo(DEVICES, file) !== null) return false;
  const isOfOthers = (one: string): boolean => OF_OTHERS.some((place) => wayTo(place, one) !== null);
  return !isOfOthers(path.posix.normalize(file)) || chosen.some((folder) => isOfOthers(folder) && wayTo(folder, file) !== null);
}
