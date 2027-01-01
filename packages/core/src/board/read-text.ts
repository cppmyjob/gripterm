import { asWords } from '../command/first-words';

/** A stage as a text describes it, before anybody has given it a number. */
export interface Described {
  readonly name: string;
  readonly say: string;
  readonly optional: boolean;
  /** Who takes part there, and what they do: empty when that is not said. */
  readonly with: Readonly<Record<string, string>>;
  /** Counts from 1. */
  readonly line: number;
}

/** What was recognised in a text: how, and the stages. */
export interface Found {
  readonly by: 'the arrows' | 'the headings' | 'the lines' | 'the list' | 'the numbered headings' | 'the numbered list';
  readonly stages: readonly Described[];
}

/** One line of the text, and which one it is. */
interface Line {
  readonly at: number;
  readonly text: string;
}
interface Numbered extends Line {
  readonly number: number;
}

/** Without what makes a text bold, a link or code. */
const bare = (text: string): string => text.replaceAll(/!?\[([^\]]*)\]\([^)]*\)/gu, '$1').replaceAll(/(?<![\p{L}\p{N}])[*_~`]+(?=\S)/gu, '').replaceAll(/(?<=\S)[*_~`]+(?![\p{L}\p{N}])/gu, '').replaceAll(/\s+/gu, ' ').trim();
const WRAPPED = /^(([*_`])\2*)((?:(?!\2).)+)\1$/su;
/** What an agent is told stays sign by sign. Only marks around the whole of it are none of its words: with such a sign inside too they belong to its parts. */
function unwrapped(text: string): string {
  const inside = WRAPPED.exec(text)?.[3];
  return inside === undefined ? text : unwrapped(inside.trim());
}
/** Signs that nobody sees are no part of it. What they turn round nobody can read as it was meant. */
const seen = (text: string): string => { const read = asWords(text); return 'refused' in read ? '' : read.words; };

const OPTIONAL = /\b(?:optional|may be skipped|can be skipped|can skip this|if needed)\b/iu;
const SAYS_OPTIONAL = /\s*\(optional\)/iu;
/** The first command in a text: `/review-code`, with or without the signs for code. */
const commandIn = (text: string): string => /(?:^|[\s(])`?(\/[a-z][\w:-]*(?:\/[\w-]+)?)`?(?=$|[\s.,;:)])/iu.exec(text)?.[1] ?? '';

/** Those who often take part, as a text speaks of them. "Lead" is a verb too, so it needs a word before it, and "3 PM" is an hour. */
const ROLES: readonly (readonly [string, RegExp])[] = [
  ['PM', /(?<!\d\s?)\bPM\b|\bproduct managers?\b/u], ['PO', /\bPO\b|\bproduct owners?\b/u], ['Lead', /\b(?:the|a|your|our|my|team|tech)\s+leads?\b/iu], ['QA', /\bQA\b|\btesters?\b/u],
  ['DevOps', /\bDevOps\b/iu], ['Designer', /\bdesigners?\b/iu], ['Analyst', /\banalysts?\b/iu],
];
const rolesIn = (text: string): Readonly<Record<string, string>> => Object.fromEntries(ROLES.filter(([, sign]) => sign.test(text)).map(([who]) => [who, '']));

/** The part of a line behind a word like "say:", up to the next sign that divides such parts. */
const partIn = (text: string, what: 'say' | 'with'): string => new RegExp(`(?:^|[\\u00B7|;]\\s*)${what}:\\s*([^\\u00B7|${what === 'with' ? ';' : ''}]+)`, 'iu').exec(text)?.[1]?.trim() ?? '';
const PARTS = /\s*[\u00B7|;]\s*(?:say|with):/iu;
const peopleIn = (text: string): Readonly<Record<string, string>> => Object.fromEntries(partIn(text, 'with').split(',').map((who) => bare(who)).filter((who) => who !== '').map((who) => [who, '']));

/** Where the name of a stage ends and what is said about it begins. */
const ENDS_A_NAME = /\s+[\u00B7|]\s+|\s+[-\u2013\u2014]\s+|:\s+|\.\s+/u;

/** "**Plan**: write it down" and "**Plan:** write it down". In "**Ship** it" only one word of the name is bold. */
function boldName(text: string): string | null {
  const mark = ['**', '__'].find((one) => text.trimStart().startsWith(one)) ?? '**';
  const [before = '', name = '', ...rest] = text.split(mark);
  const isName = before.trim() === '' && name !== '' && rest.length > 0;
  return isName && (/[.:]$/u.test(name) || /^\s*(?:[:.;,\u00B7|\u2013\u2014-]|$)/u.test(rest.join(mark))) ? name : null;
}
const HAS_A_NAME = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;

/** "Plan \u00B7 say: Write a plan \u00B7 with: PM, QA", "**Plan**: write it down", "Plan - write it down". */
function described({ text, at }: Line): Described {
  const head = boldName(text) ?? text.split(ENDS_A_NAME)[0] ?? '';
  const name = bare(head).replace(SAYS_OPTIONAL, '').replace(/[.:;,]$/u, '').trim();
  return { name: HAS_A_NAME.test(name) ? seen(name) : '', say: seen(unwrapped(partIn(text, 'say')) || commandIn(text)), optional: OPTIONAL.test(text), with: peopleIn(text), line: at + 1 };
}

/** A name, the longest words for an agent and all who take part fit into so many signs. Whatever comes behind them is no part of a stage, and to look for one there takes a while. */
const LOOKED_AT = 1500;
const linesOf = (text: string): readonly string[] => text.split(/\r?\n/u).map((line) => line.slice(0, LOOKED_AT));

const isFence = (line: string): boolean => /^\s*(?:```|~~~)/u.test(line);
/** What a document says of itself before it begins, and what stands in fences, are no stages. */
function readable(lines: readonly string[]): readonly string[] {
  const end = lines[0]?.trim() === '---' ? lines.findIndex((line, at) => at > 0 && line.trim() === '---') : -1;
  let isInside = false;
  return lines.map((line, at) => {
    if (isFence(line)) { isInside = !isInside; return ''; }
    return at <= end || isInside ? '' : line;
  });
}

/** Numbers that go up by one from 0 or 1, and at least two of them. */
function inARow<One extends Numbered>(items: readonly One[]): readonly One[] {
  const rows: One[][] = [];
  for (const item of items) {
    const last = rows.at(-1);
    if (last?.at(-1)?.number === item.number - 1) last.push(item);
    else rows.push(item.number <= 1 ? [item] : []);
  }
  return rows.find((row) => row.length > 1) ?? [];
}

interface Heading extends Line {
  readonly level: number;
}
const HIGHEST = 6;
/** "1. Plan", "Stage 2: Code" or the same with any other word before the number. */
const WITH_A_NUMBER = /^(?:\p{L}+\s+)?(\d+)(?:\s?[.):\u2013\u2014-])?\s+(\S.*)$/u;
const headingsIn = (lines: readonly string[]): readonly Heading[] => lines.flatMap((line, at) => {
  const [, signs = '', text = ''] = /^(#{1,6})\s+(\S.*)$/u.exec(line) ?? [];
  // Some close a heading with the same signs.
  return signs === '' ? [] : [{ at, level: signs.length, text: text.replace(/\s#+\s*$/u, '').trim() }];
});

/** All that stands below a heading, up to the next one that is as high. */
function below(lines: readonly string[], all: readonly Heading[], heading: Heading): string {
  let next = all.indexOf(heading) + 1;
  while ((all[next]?.level ?? 0) > heading.level) next += 1;
  return lines.slice(heading.at + 1, all[next]?.at ?? lines.length).join('\n');
}
function underHeading(lines: readonly string[], all: readonly Heading[], heading: Heading, text: string): Described {
  const own = described({ at: heading.at, text });
  const rest = below(lines, all, heading);
  return { ...own, name: seen(bare(text.split(PARTS)[0] ?? '').replace(SAYS_OPTIONAL, '').trim()), say: own.say || commandIn(rest), optional: own.optional || OPTIONAL.test(rest), with: { ...rolesIn(rest), ...own.with } };
}

function fromNumberedHeadings(lines: readonly string[]): readonly Described[] {
  const all = headingsIn(lines);
  for (let level = 1; level <= HIGHEST; level += 1) {
    const numbered = all.filter((one) => one.level === level).flatMap((heading) => { const [, number, text = ''] = WITH_A_NUMBER.exec(heading.text) ?? []; return number === undefined ? [] : [{ at: heading.at, number: Number(number), text, heading }]; });
    const row = inARow(numbered);
    if (row.length > 0) return row.map(({ heading, text }) => underHeading(lines, all, heading, text));
  }
  return [];
}

/** More headings than that are the chapters of a text. */
const MOST_HEADINGS = 12;
function fromHeadings(lines: readonly string[]): readonly Described[] {
  const all = headingsIn(lines);
  const second = all.filter(({ level }) => level === 2);
  return second.length > MOST_HEADINGS ? [] : second.map((one) => underHeading(lines, all, one, one.text));
}

function fromNumberedList(lines: readonly string[]): readonly Described[] {
  const items = lines.flatMap((line, at) => { const [, number, text = ''] = /^ {0,3}(\d+)[.)]\s+(\S.*)$/u.exec(line) ?? []; return number === undefined ? [] : [{ at, number: Number(number), text }]; });
  // Whoever lets the numbers be counted by the one who shows them writes the same one everywhere. With a heading between them each begins a list of its own.
  const isSame = items.length > 1 && items.every(({ number }) => number === 1) && !headingsIn(lines).some(({ at }) => at > (items[0]?.at ?? 0) && at < (items.at(-1)?.at ?? 0));
  return (isSame ? items : inARow(items)).map(described);
}
function fromList(lines: readonly string[]): readonly Described[] {
  return lines.flatMap((line, at) => { const text = /^ {0,3}[-*+]\s+(?:\[[ x]\]\s+)?(\S.*)$/iu.exec(line)?.[1]; return text === undefined ? [] : [described({ at, text })]; });
}

/** "Plan \u2192 Code \u2192 Review", and also ->, => and >. */
const ARROW = /\s*(?:[\u2192\u279C\u27F6]|-+>|=+>|\s>\s)\s*/u;
const partsOf = (line: string): readonly string[] => line.split(ARROW).filter((part) => part.trim() !== '');
function fromArrows(lines: readonly string[]): readonly Described[] {
  const at = lines.findIndex((line) => partsOf(line).length > 1);
  return partsOf(lines[at] ?? '').map((text) => described({ at, text }));
}

/** A longer line is a sentence of a text. */
const LONGEST = 90;
const MOST_LINES = 40;
function fromLines(lines: readonly string[]): readonly Described[] {
  const full = lines.map((line, at) => ({ text: line.trim().replace(/^\d+[.)]\s+/u, ''), at })).filter(({ text }) => text !== '');
  return full.length > MOST_LINES || full.some(({ text }) => text.length > LONGEST) ? [] : full.map(described);
}

/** The first of these that finds at least two stages says how the text is meant. */
const WAYS: readonly (readonly [Found['by'], (lines: readonly string[]) => readonly Described[]])[] = [
  ['the numbered headings', fromNumberedHeadings], ['the numbered list', fromNumberedList], ['the list', fromList], ['the headings', fromHeadings], ['the arrows', fromArrows], ['the lines', fromLines],
];

/** The stages in a text of any kind; null when nobody would see any there. */
export function stagesInText(text: string): Found | null {
  const lines = readable(linesOf(text));
  for (const [by, way] of WAYS) {
    const stages = way(lines);
    if (stages.length > 1) return { by, stages };
  }
  return null;
}

/** What a text is called: by what it says of itself, or by its first heading. */
export function titleOf(text: string): string {
  const lines = linesOf(text);
  const front = lines[0]?.trim() === '---' ? lines.slice(1, lines.findIndex((line, at) => at > 0 && line.trim() === '---')) : [];
  const said = front.find((line) => line.startsWith('title:'))?.slice('title:'.length).trim().replaceAll(/^["']|["']$/gu, '');
  const heading = headingsIn(readable(lines)).find(({ level }) => level === 1)?.text;
  return seen(bare(said ?? heading ?? '').split(/:\s/u)[0] ?? '');
}
