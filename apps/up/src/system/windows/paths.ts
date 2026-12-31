import path from 'node:path';
import { wayTo } from '@gripterm/core';

/** They stand in every folder, whatever ending they are given. Reading one would wait for a key that nobody presses. */
const DEVICE = /^(?:aux|clock\$|con|conin\$|conout\$|nul|prn|(?:com|lpt)[\d\u00B9\u00B2\u00B3])(?:\.|$)/iu;
/** The colon opens a second text behind a file. */
const FORBIDDEN = /[<>:"|?*\p{Cc}]/u;
/** Windows leaves them out when it reads a name, so two names would be one file. */
const LEFT_OUT = /[. ]$/u;
const ON_A_DRIVE = /^[a-z]:[\\/]/iu;

/** On Windows a path without a drive goes on from wherever a program is, and so does one in the way of another shell: `/c/shop`. */
const WITH_ITS_ROOT = /^(?:[a-z]:|[\\/]{2})[\\/]?/iu;
/** The drive as the shell of git writes it. */
const DRIVE_OF_A_SHELL = /^\/([a-z])\//iu;

export const isWhole = (folder: string): boolean => path.win32.isAbsolute(folder) && WITH_ITS_ROOT.test(folder);
export const asWritten = (words: string): string => words.replace(DRIVE_OF_A_SHELL, '$1:/');
/** The root of the drive it lies on. */
export function driveOf(file: string): string | null {
  return ON_A_DRIVE.test(file) ? `${file.slice(0, 'C:'.length).toUpperCase()}\\` : null;
}

/**
 * Many of them come out of a text an agent has printed, and it may have that text
 * from anywhere. To look at a share of another computer is to tell that computer who
 * the person is, so a share counts only when the person has chosen a folder on it.
 */
export function mayLookAt(file: string, chosen: readonly string[]): boolean {
  const onDrive = ON_A_DRIVE.test(file);
  if (!onDrive && !chosen.some((folder) => !ON_A_DRIVE.test(folder) && wayTo(folder, file) !== null)) return false;
  const parts = file.slice(onDrive ? 'C:'.length : 0).split(/[\\/]/u).filter((part) => part !== '' && part !== '.' && part !== '..');
  return !parts.some((part) => DEVICE.test(part) || FORBIDDEN.test(part) || LEFT_OUT.test(part));
}
