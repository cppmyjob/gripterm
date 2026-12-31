import type { Ask, EnvChange, Talk } from '@gripterm/core';

export type Row = Readonly<Record<string, unknown>>;
interface Question { readonly method: string; readonly params: object }
interface Page { readonly rows: readonly Row[]; readonly next: string | null }

/** Its own server answers questions line by line. Without its plugins it starts nothing the person has added. */
export const SERVER = ['app-server', '-c', 'features.plugins=false'];
/** Nobody listens there. Left alone, the server would call its makers when it starts. */
const NOBODY = 'http://127.0.0.1:9';
export const ALONE: EnvChange = { HTTPS_PROXY: NOBODY, HTTP_PROXY: NOBODY, ALL_PROXY: NOBODY, NO_PROXY: '' };
/** It gives no more of a list at a time. */
const MOST_AT_A_TIME = 100;
const HELLO: Question = { method: 'initialize', params: { clientInfo: { name: 'gripterm', title: 'Gripterm', version: '0' } } };

export const textOf = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);
export const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;

export function parsed(line: string): Row {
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

/** Null when it is a refusal. */
const pageIn = ({ data, nextCursor }: Row): Page | null => (Array.isArray(data) ? { rows: data.filter(isRow), next: textOf(nextCursor) } : null);

/** The pages behind its first words. */
const pagesIn = ([, ...answers]: readonly Row[]): readonly Page[] => answers.map(pageIn).filter((page) => page !== null);

interface Wanted {
  readonly method: string;
  /** What else it has to know, by its first words: a newer version may want to be asked in another way. */
  readonly params?: (hello: Row) => object;
  readonly most: number;
}

/** What it takes to start it. */
export interface Start {
  readonly args: readonly string[];
  readonly change?: EnvChange;
}

/** Asks for a list page by page, until there are enough or no more; null when it cannot say. */
export async function listFrom(ask: Ask, { args, change }: Start, { method, params, most }: Wanted): Promise<readonly Row[] | null> {
  const printed = await ask(args, change, talkAbout((answers) => {
    const [hello = {}] = answers;
    const pages = pagesIn(answers);
    const cursor = pages.at(-1)?.next ?? null;
    if (answers.length > 1 && (cursor === null || pages.flatMap(({ rows }) => rows).length >= most)) return null;
    return { method, params: { limit: Math.min(most, MOST_AT_A_TIME), ...params?.(hello), ...(cursor === null ? {} : { cursor }) } };
  }));
  const pages = pagesIn(answersIn(printed ?? ''));
  return pages.length === 0 ? null : pages.flatMap(({ rows }) => rows).slice(0, most);
}

/** Asks one thing alone. Nothing comes back from one that cannot say. */
export async function answerFrom(ask: Ask, { args, change }: Start, question: Question): Promise<Row> {
  const [, answer = {}] = answersIn(await ask(args, change, talkAbout((answers) => (answers.length > 1 ? null : question))) ?? '');
  return answer;
}
