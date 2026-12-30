import type { LaunchPlan } from '../agent/agent';
import { lastPart } from '../files/paths';
import type { Terminal } from '../terminal/terminal';

/** What the list has room for. */
const LONGEST_NAME = 60;

/** Counts what a person sees as one sign: some are made of several. */
const signs = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** Longer ones are possible, and then there are fewer of them. Nobody counts through a whole page for one line. */
const LONGEST_SIGN = 20;

const cut = (text: string, most: number): string => Array.from(signs.segment(text.slice(0, most * LONGEST_SIGN)), ({ segment }) => segment).slice(0, most).join('').trimEnd();

/** What is written over several lines, or has keys in it, is one line in the list. */
const inOneLine = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, ' ').trim();

const nameOfFolder = (folder: string): string => lastPart(folder) || 'terminal';

function withNumber(name: string, number: number): string {
  const ending = number === 1 ? '' : ` ${number}`;
  return `${cut(name, LONGEST_NAME - ending.length)}${ending}`;
}

/** As much as fits beside the state in the list. */
const LONGEST_NOTE = 40;

/** What the person has noted, as it stands there; null when that is nothing. */
export const asNote = (words: string): string | null => cut(inOneLine(words), LONGEST_NOTE) || null;

/** These words as they would stand in the list. */
export const asName = (words: string): string => cut(inOneLine(words), LONGEST_NAME);

/** A whole path as it stands in a text: in quotes when it has a space. An address of the web is none, and neither is a command. */
const WAY = /(?<=^|\s)(?:"(?:[a-z]:[\\/]|\\\\|\/)[^"]*"|(?:[a-z]:[\\/]|\\\\|\/(?=[^\s/]+\/))\S+)/giu;

/** The words somebody has begun with, for a list where there is room for one line: the beginning of all paths is the same, so of each there is only the end. */
export const withoutWays = (words: string): string => words.replaceAll(WAY, (way) => lastPart(way.replaceAll('"', '')));

/** What a terminal is called, or the name of the folder when that is nothing; and a number when somebody has it already. */
export function nameFor(wanted: string, folder: string, taken: readonly string[]): string {
  const name = inOneLine(wanted) || nameOfFolder(folder);
  const others = new Set(taken.map((other) => other.toLowerCase()));
  for (let number = 1; ; number += 1) {
    const candidate = withNumber(name, number);
    if (!others.has(candidate.toLowerCase())) return candidate;
  }
}

/** It is what a terminal in this folder is called when nobody calls it anything, with a number or without. */
export function isOfTheFolder(name: string, folder: string): boolean {
  const number = Number(/ (\d+)$/u.exec(name)?.[1] ?? 1);
  return [1, number].some((one) => withNumber(nameOfFolder(folder), one).toLowerCase() === name.toLowerCase());
}

/** What the agent has to know of the name when it is started. One that was written for another conversation is not for this one. */
export function nameToTell({ written, conversation }: Pick<Terminal, 'conversation' | 'written'>): LaunchPlan['name'] {
  if (!written) return null;
  return { words: written.name, isKnown: written.isKnown || (written.conversation !== null && written.conversation !== conversation?.id) };
}
