import { type Said, type Seen, paragraphsOf } from '@gripterm/core';

const SIGN = /^\S/u;
const PERSON = /^[\u203A\u00BB] /u;
/** Before what it says it is pale, before what it has done it is bright. */
const POINT = '\u2022 ';
const SHORTENED = `${POINT}Context compacted`;
/** Said by the program itself: that the person should begin a new one, or what the command `/status` shows. */
const ASIDE = /^[\u26A0\u256D\u2502\u2570\u2500]/u;
const TIP = /^\s+\u2514 Tip: /u;
const SCROLLED = '\u2193 Back to bottom';

const FIRST_ANSWER = /^\s*(?:\u203A )?1\. \S/u;
const MARKED_ANSWER = /^\s*\u203A \d+\. \S/u;
const COMMAND = /^\s+\$ /u;
const WHICH_QUESTION = /^\s+Question \d+\/\d+/u;

const isEmpty = (row: string | undefined): boolean => (row ?? '').trim() === '';

/** The command it wants to run, or what stands above the answers. */
function choiceOn(rows: readonly string[]): Said | null {
  // Points with numbers may stand in any text. Of answers to choose from one is marked.
  const marked = rows.findLastIndex((row) => MARKED_ANSWER.test(row));
  const answers = rows.findLastIndex((row, place) => place <= marked && FIRST_ANSWER.test(row));
  if (answers === -1) return null;
  const asked = rows.slice(rows.findLastIndex((row, place) => place < answers && SIGN.test(row)) + 1, answers);
  const command = asked.findIndex((row) => COMMAND.test(row));
  if (command !== -1) {
    const end = asked.findIndex((row, place) => place > command && isEmpty(row));
    return { kind: 'choice', words: asked.slice(command, end === -1 ? undefined : end).map((row) => row.replace(COMMAND, '').trim()).join(' ') };
  }
  const paragraphs = paragraphsOf(asked.filter((row) => !WHICH_QUESTION.test(row)));
  return { kind: 'choice', words: paragraphs.findLast((paragraph) => paragraph.endsWith('?')) ?? paragraphs.at(-1) ?? '' };
}

/** A tip may go over more than one row. */
function withoutTip(rows: readonly string[]): readonly string[] {
  const tip = rows.findIndex((row) => TIP.test(row));
  if (tip === -1) return rows;
  const end = rows.findIndex((row, place) => place > tip && isEmpty(row));
  return [...rows.slice(0, tip), ...(end === -1 ? [] : rows.slice(end))];
}

function answerOf(rows: readonly string[], isWhole: boolean): Said {
  const paragraphs = paragraphsOf(withoutTip(rows).map((row) => (row.startsWith(POINT) ? row.slice(POINT.length) : row)));
  return paragraphs.length === 0 ? { kind: 'nothing' } : { kind: 'answer', paragraphs, isWhole };
}

/** What begins with the last sign at the left edge, from the bottom up, until it is something that was said or done. */
function lastOf(rows: readonly string[], written: readonly string[]): Said {
  const at = rows.findLastIndex((row) => SIGN.test(row));
  if (at === -1) return answerOf(rows, false);
  const [first = '', ...rest] = rows.slice(at);
  if (ASIDE.test(first)) return lastOf(rows.slice(0, at), written);
  if (first.startsWith(SHORTENED)) return { kind: 'shortened' };
  // In the first row the words of the person stay while a long answer moves up behind them.
  if (PERSON.test(first)) return at === 0 ? answerOf(rest, false) : { kind: 'nothing' };
  return first.startsWith(POINT) && written[at]?.startsWith(POINT) !== true ? answerOf([first, ...rest], true) : { kind: 'nothing' };
}

/** What Codex has said last, or what it asks. What is pale from one end of a row to the other the program has written itself. */
export function saidOnScreen({ rows, written, cursor }: Seen): Said | null {
  if (cursor === null) return choiceOn(rows);
  const above = rows.map((row, place) => (isEmpty(written[place]) ? '' : row)).slice(0, rows.findLastIndex((row, place) => place <= cursor && PERSON.test(row)));
  return above.some((row) => row.includes(SCROLLED)) ? null : lastOf(above, written);
}
