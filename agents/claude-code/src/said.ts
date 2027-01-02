import { type Said, type Seen, lastRowsOf, paragraphsOf, whatRuns } from '@gripterm/core';

/** From one edge to the other: above the line where one writes, above a question, and the thick one above a window of the program itself. */
const EDGE = /^[\u2500\u2594]{3}/u;
/** The plain one in a terminal it does not know. */
const PERSON = /^[\u276F>]/u;
/** Another agent has said that, or an addition to the program. It begins something new as the person does, so an answer above it is an old one. */
const FROM_OTHERS = /^\u203A (?:Message|Prompt) from /u;
const SIGN = /^\S/u;
const BAR = '\u2502';

/** The point stands before what it says and before what it does, and on a Mac it is another one. What it does has an angle below. */
const POINT = /^[\u25CF\u23FA] /u;
const ANGLE = /^\s+\u23BF/u;
/** These have the point of an answer or the sign of a mishap, and what stands above them holds. What it says of the messages of others has only that sign: behind the point an answer may begin with the same words. */
const OWN = /^(?:[\u2237\u25CF\u23FA] (?:Background command "|How is Claude doing this session\?|Ran \d+ stop hook|Task ")|\u2237 (?:Cross-session message |Held peer message |Released \d+ held ))/u;
const MISHAP = /^\u2237 ?/u;
/** It has thrown the words of the person away, and has done nothing. That is no mishap of its service. */
const NOTHING_KNOWN = /^\u2237 (?:Unknown command|Args from unknown skill): /u;
const STOPPED = /^Interrupted\b/u;
const SHORTENED = /^\s+\u23BF\s+Compacted/u;
/** After an hour of rest. Nobody has seen how that is drawn, only what it says. */
const SHORTENED_AT_REST = /^\W*Compacted while idle\b/u;
/** In the ordinary look it draws the last answers once more below this. */
const DRAWN_ANEW = '\u2237 Conversation compacted';
/** A hook of the person may say something, and that hangs on the answer. */
const HOOK = /^\s+\u23BF\s+\S+ says: /u;
const QUOTATION = /^(?<before>\s*)\u258E ?/u;

const SCROLLED = /\(ctrl\+end\) \u2193\s*$/u;
/** Where that is said: above the line, with nothing or one more hint between them. */
const NEAR = 3;

const DASHES = /^\s*\u254C{3}/u;
const COMMAND = 'command';
/** Another agent has written something, and its program hands that on only when the person says Yes. From whom it is and what it says the list tells already. */
const HELD = 'Held message from another session';
const BEFORE_A_COMMAND = /^\s*(?:\u2502 ?)?/u;
const FIRST_ANSWER = /^\s+(?:[\u276F>] )?1\. \S/u;
const MARKED_ANSWER = /^\s+[\u276F>] /u;
/** What the agent asks itself begins so, and a plan it has written ends so. */
const ASKS_ITSELF = /^\s+Ask(?:\s|$)/u;
const ABOUT_A_PLAN = 'Would you like to proceed?';

/** The place of the bar in a row. A sign that is as wide as two moves it to the left. */
const barIn = (row: string, column: number): number => row.lastIndexOf(BAR, column);

/** What stands beside the conversation is behind a bar, in one column of every row down to the edge. A table has it only in some. */
function withoutPanel(rows: readonly string[]): readonly string[] {
  const [top = ''] = rows;
  for (let column = top.lastIndexOf(BAR); column > 0; column = top.lastIndexOf(BAR, column - 1)) {
    const end = rows.findIndex((row) => barIn(row, column) * 2 < column);
    if (end === -1 || EDGE.test(rows[end] ?? '')) return rows.map((row, place) => (end === -1 || place < end ? row.slice(0, barIn(row, column)).trimEnd() : row));
  }
  return rows;
}

/** What it asks about, where its own question says less: the command it wants to run, or a message. Null when that is something else. */
function aboutWhat(title: string, asked: readonly string[]): string | null {
  // Where the screen was drawn anew there may be blanks behind the words of a row.
  const about = title.trim();
  if (about === HELD) return HELD;
  const from = asked.findIndex((row) => DASHES.test(row));
  if (!about.endsWith(COMMAND) || from === -1) return null;
  const rows = asked.slice(from + 1, asked.findIndex((row, place) => place > from && DASHES.test(row)));
  return whatRuns(rows.map((row) => row.replace(BEFORE_A_COMMAND, '').trim()).join(' '));
}

/** The command it wants to run, or what stands above the answers. */
function choiceOn(rows: readonly string[]): Said | null {
  const marked = rows.findLastIndex((row) => MARKED_ANSWER.test(row));
  // Points with numbers may stand in any text. Of answers to choose from one is marked.
  const numbered = rows.findLastIndex((row, place) => place <= marked && FIRST_ANSWER.test(row));
  const answers = numbered === -1 ? marked : numbered;
  const top = rows.findLastIndex((row, place) => place < answers && EDGE.test(row));
  if (top === -1) return null;
  const [title = '', ...asked] = rows.slice(top + 1, answers);
  const about = aboutWhat(title, asked);
  if (about !== null) return { kind: 'choice', words: about };
  const paragraphs = paragraphsOf([title, ...asked]);
  const words = paragraphs.findLast((paragraph) => paragraph.endsWith('?')) ?? paragraphs.at(-1) ?? '';
  return { kind: 'choice', words, ...(ASKS_ITSELF.test(title) || words === ABOUT_A_PLAN ? { isOwn: true } : {}) };
}

function withoutHook(rows: readonly string[]): readonly string[] {
  const hook = rows.findIndex((row) => HOOK.test(row));
  return hook === -1 ? rows : rows.slice(0, hook);
}

const withoutPoint = (row: string): string => row.replace(POINT, '');

const answerOf = (rows: readonly string[], isWhole: boolean): Said => {
  const paragraphs = paragraphsOf(withoutHook(rows).map((row) => withoutPoint(row).replace(QUOTATION, '$<before>')));
  return paragraphs.length === 0 ? { kind: 'nothing' } : { kind: 'answer', paragraphs, isWhole };
};

/** Either the person has stopped it, or the program says what has gone wrong, or that it has nothing to do. */
function mishapOf(rows: readonly string[], above: readonly string[]): Said {
  const [words = ''] = paragraphsOf(rows.map((row) => row.replace(MISHAP, '')));
  return STOPPED.test(words) || NOTHING_KNOWN.test(rows[0] ?? '') ? { kind: 'nothing' } : { kind: 'refused', words, below: lastRowsOf(above) };
}

/** By a command of the person, which stands above that, or by itself. */
const isShortened = (first: string, rest: readonly string[]): boolean => [first, ...rest].some((row) => SHORTENED_AT_REST.test(row)) || (PERSON.test(first) && rest.some((row) => SHORTENED.test(row)));

/** What begins with the last sign at the left edge, from the bottom up, until it is something that was said or done. */
function lastOf(rows: readonly string[]): Said {
  const at = rows.findLastIndex((row) => SIGN.test(row));
  if (at === -1) return answerOf(rows, false);
  const [first = '', ...rest] = rows.slice(at);
  if (isShortened(first, rest)) return { kind: 'shortened' };
  // In the first row the words of the person stay while a long answer moves up behind them.
  if (PERSON.test(first) || FROM_OTHERS.test(first)) return at === 0 ? answerOf(rest, false) : { kind: 'nothing' };
  return saidIn(first, rest, rows.slice(0, at));
}

/** What the agent or its program has said there. Nobody else has. */
function saidIn(first: string, rest: readonly string[], above: readonly string[]): Said {
  if (MISHAP.test(first) && !OWN.test(first)) return mishapOf([first, ...rest], above);
  if (OWN.test(first) || !POINT.test(first)) return lastOf(above);
  return withoutHook(rest).some((row) => ANGLE.test(row)) ? { kind: 'nothing' } : answerOf([first, ...rest], true);
}

const NO_COMMAND = /^\u2237 Unknown command: (.*)$/u;
/** The commands it has thrown away because it knows none of that name. A long name goes on in the next row. */
export const unknownOnScreen = ({ rows }: Seen): readonly string[] => rows.flatMap((row, at) => {
  const [, name] = NO_COMMAND.exec(row) ?? [];
  if (name === undefined) return [];
  const next = rows.findIndex((other, place) => place > at && (SIGN.test(other) || other.trim() === ''));
  return [[name, ...rows.slice(at + 1, next === -1 ? rows.length : next)].map((part) => part.trim()).join('')];
});

/** The place of the line where one writes; -1 when it is not there. */
const placeOfTheLine = (rows: readonly string[]): number => rows.findLastIndex((row, place) => PERSON.test(row) && EDGE.test(rows[place - 1] ?? ''));

/** How the last words begin that the person has sent: with the sign at the left edge, also as long as they wait for the end of a turn. */
export function sentOnScreen({ rows: all }: Seen): string | null {
  const rows = withoutPanel(all);
  return rows.slice(0, Math.max(0, placeOfTheLine(rows))).findLast((row) => PERSON.test(row))?.replace(PERSON, '').trim() ?? null;
}

/** What begins in the right half is said by the program: how hard it tries, or how full the conversation is. */
const isHint = (row: string, width: number): boolean => row.search(/\S/u) * 2 > width;

/** What Claude Code has said last, or what it asks. */
export function saidOnScreen({ rows: all }: Seen): Said | null {
  const rows = withoutPanel(all);
  const line = placeOfTheLine(rows);
  if (line === -1) return choiceOn(rows);
  const edge = line - 1;
  if (rows.slice(Math.max(0, edge - NEAR), edge).some((row) => SCROLLED.test(row))) return { kind: 'scrolled' };
  const above = rows.slice(0, edge).filter((row, place) => place < edge - 1 || !isHint(row, rows[edge]?.length ?? 0));
  // Nobody has said a word since then, so this answer is an old one.
  const isOld = above.findLastIndex((row) => row.startsWith(DRAWN_ANEW)) > above.findLastIndex((row) => PERSON.test(row) || FROM_OTHERS.test(row));
  return isOld ? { kind: 'shortened' } : lastOf(above);
}
