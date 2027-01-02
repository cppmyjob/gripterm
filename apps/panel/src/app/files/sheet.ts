import type { LettersName } from '@gripterm/core';
import type { Draft, Picture, TextFile } from '@gripterm/protocol';

/** How a text is shown: a document as it is meant to be read, with what has changed in it, or by itself. */
export type Mode = 'changes' | 'edit' | 'read';

/** A file as the page has it. */
export interface Sheet {
  readonly path: string;
  /** What was on the disk when the page looked the last time. Null until then, and when nothing is there. */
  readonly file: TextFile | null;
  readonly picture: Picture | null;
  /** In which the person wants it to be read; null as long as they have not said it. */
  readonly letters: LettersName | null;
  /** As the last commit has it. Null when no commit has it, and undefined until that is known. */
  readonly before: string | null | undefined;
  /** What the person has written and not saved. */
  readonly draft: Omit<Draft, 'path'> | null;
  /** What somebody else has made of the file since the person has seen it: another text, or nothing at all. Nothing is saved until the person has said what counts. */
  readonly theirs: { readonly file: TextFile | null } | null;
  /** Why the file cannot be seen now. */
  readonly trouble: string | null;
  /** What came of the last deed of the person. */
  readonly note: string | null;
}

export const newSheet = (path: string): Sheet => ({ path, file: null, picture: null, letters: null, before: undefined, draft: null, theirs: null, trouble: null, note: null });

const MARKDOWN = /\.(?:md|markdown)$/iu;
const GONE = 'This file is not there any more.';

export const textOf = ({ draft, file }: Sheet): string => draft?.text ?? file?.text ?? '';

/** What the text is compared with; null when there is nothing to compare. Theirs comes first: the person has to choose between that and their own. */
export function comparedWith(sheet: Sheet): string | null {
  const other = sheet.theirs === null ? sheet.before ?? null : sheet.theirs.file?.text ?? null;
  return other === textOf(sheet) ? null : other;
}

/** The ways this file can be shown. They stand in one order, so that a button does not move under the mouse. When there are two texts both have to be seen. */
export function modesOf(sheet: Sheet): readonly Mode[] {
  const changes: readonly Mode[] = comparedWith(sheet) === null ? [] : ['changes'];
  if (sheet.theirs !== null) return changes.length === 0 ? ['edit'] : changes;
  const document: readonly Mode[] = MARKDOWN.test(sheet.path) ? ['read'] : [];
  return [...document, ...changes, 'edit'];
}

/** How a file is shown until the person chooses: with its changes, when there are any. A line somebody has named is looked for in the text itself. */
export function firstOf(modes: readonly Mode[], line: number | null): Mode {
  const wanted = line === null ? 'changes' : 'edit';
  return modes.includes(wanted) ? wanted : modes.at(-1) ?? 'edit';
}

/** One that is over is only looked at: what was changed in it, or all of it when nothing can be compared. */
export const modesOfThePast = (sheet: Sheet): readonly Mode[] => (comparedWith(sheet) === null ? ['edit'] : ['changes']);

/** The disk has this text now. Without a draft that is simply the text; with one the person has to choose, unless they have seen it or have written the same. */
export function met(sheet: Sheet, file: TextFile): Sheet {
  const now: Sheet = { ...sheet, picture: null, trouble: null };
  if (sheet.draft === null || sheet.draft.text === file.text) return { ...now, file, draft: null, theirs: null };
  return sheet.draft.stamp === file.stamp ? { ...now, file, theirs: null } : { ...now, theirs: { file } };
}

/** Nothing is on the disk any more. What the person was reading stays in sight, and what they have written waits for them. */
export const lost = (sheet: Sheet): Sheet => (sheet.draft === null ? { ...sheet, trouble: GONE } : { ...sheet, trouble: null, theirs: sheet.draft.stamp === null ? null : { file: null } });

const KEYS = ['path', 'file', 'theirs', 'draft', 'letters', 'before', 'picture', 'note', 'trouble'] as const satisfies readonly (keyof Sheet)[];
/** Nothing is another one. What stands on the disk instead is wrapped anew each time somebody looks. */
export const isSameSheet = (one: Sheet, other: Sheet): boolean => KEYS.every((key) => one[key] === other[key] || (key === 'theirs' && one.theirs?.file === other.theirs?.file));

/** The person has changed the text. Written back to what it was, it is no change. */
export function written(sheet: Sheet, text: string): Sheet {
  const now = sheet.theirs === null ? sheet.file : sheet.theirs.file;
  if (now?.text === text) return { ...sheet, file: now, draft: null, theirs: null, note: null };
  const { stamp, letters } = sheet.file ?? { stamp: null, letters: { name: 'utf-8', marked: false } };
  return { ...sheet, draft: { ...sheet.draft ?? { stamp, letters }, text }, note: null };
}

/** Everything that was not saved is taken back, and theirs counts when there is one. */
export function undone(sheet: Sheet): Sheet {
  const file = sheet.theirs === null ? sheet.file : sheet.theirs.file;
  return { ...sheet, file, draft: null, theirs: null, note: null, trouble: sheet.theirs !== null && file === null ? GONE : null };
}

/** The person has seen theirs and wants their own to stand there. It is written in the letters the file has now, when those can be read. */
export function insisted(sheet: Sheet): Sheet {
  const { draft, theirs } = sheet;
  if (draft === null || theirs === null) return sheet;
  const letters = theirs.file?.locked === null ? theirs.file.letters : draft.letters;
  return { ...sheet, file: theirs.file, theirs: null, draft: { ...draft, stamp: theirs.file?.stamp ?? null, letters, insists: true } };
}

/** It has been written to the disk. The person may have gone on writing meanwhile. */
export function saved(sheet: Sheet, { text, letters }: Pick<Draft, 'letters' | 'text'>, stamp: string): Sheet {
  const file: TextFile = { path: sheet.path, guessed: sheet.file?.guessed ?? false, locked: null, text, letters, stamp };
  const draft = sheet.draft === null || sheet.draft.text === text ? null : { ...sheet.draft, stamp };
  return { ...sheet, file, draft, theirs: null, trouble: null, note: 'Saved.' };
}
