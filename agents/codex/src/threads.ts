import type { Ask } from '@gripterm/core';
import { ALONE, type Row, SERVER, answerFrom, isRow, listFrom, textOf } from './server';

/** A conversation, as its own server tells of it. */
export interface Thread {
  readonly id: string;
  /** Given by the person or made up by the program. It does not say which. */
  readonly name: string | null;
  /** The first words of the person. */
  readonly words: string | null;
  readonly bornAt: number;
  /** When something was said in it the last time. */
  readonly saidAt: number;
}

interface Wanted {
  readonly folder: string;
  readonly most: number;
}

/** What was said lies on this computer. */
const START = { args: SERVER, change: ALONE };
const SECOND = 1000;
/** From this version on its own list shows the conversations with every model, and only those of the account that is signed in. */
const SHOWS_ALL_MODELS = { major: 0, minor: 180 };

const timeOf = (value: unknown): number => (typeof value === 'number' ? value * SECOND : 0);
const inOneLine = (text: string): string => text.replaceAll(/\s+/gu, ' ').trim();

/** As long as there is no name a newer version gives the first words in its place, and cuts them. */
function isOnlyTheWords(name: string, words: string): boolean {
  const [given, said] = [inOneLine(name), inOneLine(words)];
  return given === said || (given.endsWith('\u2026') && said.startsWith(given.slice(0, -1)));
}

function threadIn({ id, name, preview, createdAt, updatedAt }: Row): Thread | null {
  if (typeof id !== 'string') return null;
  const [given, words] = [textOf(name), textOf(preview)];
  return { id, name: given !== null && isOnlyTheWords(given, words ?? '') ? null : given, words, bornAt: timeOf(createdAt), saidAt: timeOf(updatedAt) };
}

function showsAllModels({ userAgent }: Row): boolean {
  const [, major = '0', minor = '0'] = /\/(\d+)\.(\d+)/u.exec(textOf(userAgent) ?? '') ?? [];
  return Number(major) > SHOWS_ALL_MODELS.major || Number(minor) >= SHOWS_ALL_MODELS.minor;
}

/** Asks Codex which conversations it has had in a folder, as its own list shows them, the last one first; null when it cannot say. */
export async function threads(ask: Ask, { folder, most }: Wanted): Promise<readonly Thread[] | null> {
  const params = (hello: Row): object => ({ sortKey: 'updated_at', cwd: folder, ...(showsAllModels(hello) ? { modelProviders: [], currentAccountOnly: true } : {}) });
  const rows = await listFrom(ask, START, { method: 'thread/list', params, most });
  return rows?.map(threadIn).filter((thread) => thread !== null) ?? null;
}

/** Asks it about one conversation, by its whole number; null when it cannot say. */
export async function threadOf(ask: Ask, id: string): Promise<Thread | null> {
  const { thread } = await answerFrom(ask, START, { method: 'thread/read', params: { threadId: id, includeTurns: false } });
  return isRow(thread) ? threadIn(thread) : null;
}
