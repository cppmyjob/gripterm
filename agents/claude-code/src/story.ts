import { closeSync, fstatSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import path from 'node:path';
import { isOfTheFolder } from '@gripterm/core';

/** So much is read at the beginning of a file and at its end. The program itself looks no further for a name. */
const WINDOW = 65_536;
/** Who may have given a name when it was the person: there, by a command, in an editor, from the phone, or by a hook of theirs. */
const BY_THE_PERSON: ReadonlySet<string> = new Set(['command', 'hook', 'host', 'remote', 'user']);
/** Two open conversations may not have one name, so the program adds two words to the second. */
const ADDITION = /-[a-z]+-[a-z]+$/u;
const COMMAND = /<command-name>([\s\S]*?)<\/command-name>/u;
const BEHIND_IT = /<command-args>([\s\S]*?)<\/command-args>/u;
const FOR_THE_SHELL = /<bash-input>([\s\S]*?)<\/bash-input>/u;
const PASTED = /<\/?pasted_content[^>]*>/gu;
/** The program speaks in the name of the person there. */
const NOT_THEIRS = /^\s*(?:<[a-z][\w-]*[\s>]|\[Request interrupted by user)/u;

type Line = Readonly<Record<string, unknown>>;

/** What the files of a conversation tell of it. They are the program's own and may be written in another way tomorrow, so whatever is not understood is left out. */
export interface Story {
  /** What it was called, and when that was a word of the person. */
  readonly name: { readonly words: string; readonly saidAt: number | null } | null;
  /** What the program calls it as long as nobody has given it a name. */
  readonly title: string | null;
  readonly words: string | null;
  /** Where it is at home. */
  readonly folder: string | null;
  readonly isBranch: boolean;
  readonly bornAt: number;
}

/** What stands about the name beside a conversation. */
interface Beside {
  readonly name: string;
  /** Null when an older program has written it: that one did so only when it was the person. */
  readonly by: string | null;
  readonly at: number;
}

const textOf = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);
const inOneLine = (text: string): string | null => textOf(text.replaceAll(/\s+/gu, ' ').trim());

function parsed(text: string): Line | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Line : null;
  } catch {
    return null;
  }
}

/** Both ends of a file, line by line. What is cut at an edge is no line, and in a short file both are all of it. */
function endsOf(file: string): { readonly head: readonly Line[]; readonly tail: readonly Line[]; readonly bornAt: number } | null {
  let open: number | null = null;
  try {
    open = openSync(file, 'r');
    const found = fstatSync(open);
    if (!found.isFile()) return null;
    const { size, birthtimeMs } = found;
    const at = (from: number): string => { const piece = Buffer.alloc(Math.min(WINDOW, size)); readSync(open ?? 0, piece, 0, piece.length, from); return piece.toString(); };
    const lines = (text: string): readonly Line[] => text.split('\n').map(parsed).filter((line) => line !== null);
    return { head: lines(at(0)), tail: lines(at(Math.max(0, size - WINDOW))), bornAt: birthtimeMs };
  } catch {
    return null;
  } finally {
    if (open !== null) closeSync(open);
  }
}

const lastOf = (lines: readonly Line[], type: string, field: string): string | null => lines.filter((line) => line.type === type).map((line) => textOf(line[field])).findLast((text) => text !== null) ?? null;

/** Where the program writes down who has given the name. */
export const besideIt = (file: string): string => path.join(file.slice(0, -'.jsonl'.length), 'custom-title.json');

function giverOf(file: string): Beside | null {
  const beside = besideIt(file);
  try {
    const { customTitle, by, at } = parsed(readFileSync(beside, 'utf8')) ?? {};
    const name = textOf(customTitle);
    return name === null ? null : { name, by: textOf(by), at: Date.parse(textOf(at) ?? '') || statSync(beside).mtimeMs };
  } catch {
    return null;
  }
}

/** The end of the file counts, then the record, then its beginning, as the program does it. But the name of a folder is none unless the person has given it. */
function nameOf({ head, tail }: { readonly head: readonly Line[]; readonly tail: readonly Line[] }, beside: Beside | null, folders: readonly string[]): Story['name'] {
  const isNone = (name: string): boolean => folders.some((folder) => isOfTheFolder(name, folder));
  const last = lastOf(tail, 'custom-title', 'customTitle');
  const isTheirs = beside !== null && (beside.by === null || BY_THE_PERSON.has(beside.by));
  if (isTheirs && (last === null || last === beside.name || isNone(last))) return { words: beside.name, saidAt: beside.at };
  const asGiven = (name: string): string => (beside?.by === 'collision' && beside.name === name ? name.replace(ADDITION, '') : name);
  const words = [last, beside?.name ?? null, lastOf(head, 'custom-title', 'customTitle')].filter((name) => name !== null).map(asGiven).find((name) => !isNone(name));
  return words === undefined ? null : { words, saidAt: null };
}

/** What a person has written, without what the program has put around it. */
function wordsIn(text: string, isLocal: boolean): string | null {
  const command = COMMAND.exec(text)?.[1];
  if (command !== undefined) return isLocal ? null : inOneLine(`${command} ${BEHIND_IT.exec(text)?.[1] ?? ''}`);
  const line = FOR_THE_SHELL.exec(text)?.[1];
  if (line !== undefined) return inOneLine(`! ${line}`);
  const plain = text.replaceAll(PASTED, '');
  return NOT_THEIRS.test(plain) ? null : inOneLine(plain);
}

/** The program writes much there in the name of the person: what it reminds the agent of, what a helper was asked, that a task has ended. */
function isFromThePerson({ type, isMeta, isCompactSummary, isSidechain, origin }: Line): boolean {
  const who = (origin as Line | undefined)?.kind ?? 'human';
  return type === 'user' && who === 'human' && ![isMeta, isCompactSummary, isSidechain].includes(true);
}

function wordsOf(line: Line): string | null {
  if (!isFromThePerson(line)) return null;
  const { message, rowSource } = line;
  const content = (message as Line | undefined)?.content;
  const pieces = Array.isArray(content) ? content as readonly (Line | null)[] : [{ type: 'text', text: content }];
  if (pieces.some((piece) => piece?.type === 'tool_result')) return null;
  return pieces.map((piece) => (piece?.type === 'text' && typeof piece.text === 'string' ? wordsIn(piece.text, rowSource === 'local') : null)).find((words) => words !== null) ?? null;
}

/** Reads what the files of a conversation tell; null when there are none. The names of these folders are no names of a conversation. */
export function readStory(file: string, folders: readonly string[]): Story | null {
  const ends = endsOf(file);
  if (ends === null) return null;
  const { head, tail, bornAt } = ends;
  const folder = lastOf(tail, 'relocated', 'relocatedCwd') ?? head.map(({ cwd }) => textOf(cwd)).find((cwd) => cwd !== null) ?? null;
  return {
    name: nameOf(ends, giverOf(file), folder === null ? folders : [folder, ...folders]),
    title: lastOf(tail, 'ai-title', 'aiTitle') ?? lastOf(head, 'ai-title', 'aiTitle'),
    words: head.map(wordsOf).find((words) => words !== null) ?? null,
    folder,
    isBranch: head.some(({ forkedFrom }) => forkedFrom !== undefined),
    bornAt,
  };
}
