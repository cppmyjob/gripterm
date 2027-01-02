import type { Seen } from '@gripterm/core';

/** It stands before the words, and is the plain one in a terminal it does not know. Before an answer that can be chosen it stands further to the right, and older words of the person have no line above them. */
const SIGN = /^[\u276F>](?=\s|$)/u;
/** Above and below there is a line from one edge to the other. The name of the conversation may be at the end of it. */
const EDGE = /^\u2500{3}/u;

/** What somebody has begun to write to Claude Code; null when it asks something, or shows something else in that place. */
export function lineOnScreen({ rows, written }: Seen): string | null {
  const from = rows.findLastIndex((row, place) => SIGN.test(row) && EDGE.test(rows[place - 1] ?? ''));
  const to = rows.findIndex((row, place) => place > from && EDGE.test(row));
  return from === -1 || to === -1 ? null : written.slice(from, to).join('\n').replace(SIGN, '').trim();
}

/** Of a long text only this stands there: which one it is in this conversation, and how many rows come after the first. */
const PASTED = /^\[Pasted text #\d+ \+(\d+) lines\]$/u;
export const holds = (line: string, text: string): boolean => PASTED.exec(line)?.[1] === `${text.split('\n').length - 1}`;
