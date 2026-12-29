import type { Ask, EnvChange, Talk } from '@gripterm/core';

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

const SERVER = ['app-server', '-c', 'features.plugins=false'];
/** Nobody listens there. Left alone, the server would call its makers when it starts. */
const NOBODY = 'http://127.0.0.1:9';
const ALONE: EnvChange = { HTTPS_PROXY: NOBODY, HTTP_PROXY: NOBODY, ALL_PROXY: NOBODY, NO_PROXY: '' };
/** It gives no more of them at a time. */
const MOST_AT_A_TIME = 100;
const SECOND = 1000;
/** From this version on its own list shows the conversations with every model, and only those of the account that is signed in. */
const SHOWS_ALL_MODELS = { major: 0, minor: 180 };

type Row = Readonly<Record<string, unknown>>;
interface Question { readonly method: string; readonly params: object }
interface Page { readonly rows: readonly Row[]; readonly next: string | null }

const HELLO: Question = { method: 'initialize', params: { clientInfo: { name: 'gripterm', title: 'Gripterm', version: '0' } } };

const textOf = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);
const timeOf = (value: unknown): number => (typeof value === 'number' ? value * SECOND : 0);
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;

function parsed(line: string): Row {
  try {
    const value: unknown = JSON.parse(line);
    return isRow(value) ? value : {};
  } catch {
    return {};
  }
}

/** What it has answered to the first question, the second and so on, as far as the lines are whole. A refusal is an answer without a result. */
function answersIn(printed: string): readonly Row[] {
  const lines = printed.split('\n').map(parsed);
  const answers: Row[] = [];
  for (let answer = lines.find(({ id }) => id === 1); answer !== undefined; answer = lines.find(({ id }) => id === answers.length + 1)) answers.push(isRow(answer.result) ? answer.result : {});
  return answers;
}

/** Greets it, and then asks one question after the other: each when the one before is answered, until there is none. */
function talkAbout(next: (answers: readonly Row[]) => Question | null): Talk {
  let asked = 0;
  const say = (question: Question): string => { asked += 1; return `${JSON.stringify({ id: asked, ...question })}\n`; };
  return (printed) => {
    if (asked === 0) return say(HELLO);
    const answers = answersIn(printed);
    if (answers.length < asked) return '';
    const question = next(answers);
    if (question === null) return null;
    return `${asked === 1 ? `${JSON.stringify({ method: 'initialized' })}\n` : ''}${say(question)}`;
  };
}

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

/** Null when it is a refusal. */
const pageIn = ({ data, nextCursor }: Row): Page | null => (Array.isArray(data) ? { rows: data.filter(isRow), next: textOf(nextCursor) } : null);

function showsAllModels({ userAgent }: Row): boolean {
  const [, major = '0', minor = '0'] = /\/(\d+)\.(\d+)/u.exec(textOf(userAgent) ?? '') ?? [];
  return Number(major) > SHOWS_ALL_MODELS.major || Number(minor) >= SHOWS_ALL_MODELS.minor;
}

/** Asks Codex which conversations it has had in a folder, as its own list shows them, the last one first; null when it cannot say. */
export async function threads(ask: Ask, { folder, most }: Wanted): Promise<readonly Thread[] | null> {
  const pagesIn = ([, ...answers]: readonly Row[]): readonly Page[] => answers.map(pageIn).filter((page) => page !== null);
  const printed = await ask(SERVER, ALONE, talkAbout((answers) => {
    const [hello = {}] = answers;
    const pages = pagesIn(answers);
    const cursor = pages.at(-1)?.next ?? null;
    if (answers.length > 1 && (cursor === null || pages.flatMap(({ rows }) => rows).length >= most)) return null;
    const theirs = showsAllModels(hello) ? { modelProviders: [], currentAccountOnly: true } : {};
    return { method: 'thread/list', params: { limit: Math.min(most, MOST_AT_A_TIME), sortKey: 'updated_at', cwd: folder, ...theirs, ...(cursor === null ? {} : { cursor }) } };
  }));
  const pages = pagesIn(answersIn(printed ?? ''));
  return pages.length === 0 ? null : pages.flatMap(({ rows }) => rows).slice(0, most).map(threadIn).filter((thread) => thread !== null);
}

/** Asks it about one conversation, by its whole number; null when it cannot say. */
export async function threadOf(ask: Ask, id: string): Promise<Thread | null> {
  const printed = await ask(SERVER, ALONE, talkAbout((answers) => (answers.length > 1 ? null : { method: 'thread/read', params: { threadId: id, includeTurns: false } })));
  const [, { thread } = {}] = answersIn(printed ?? '');
  return isRow(thread) ? threadIn(thread) : null;
}
