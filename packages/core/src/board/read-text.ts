import { asWords } from '../command/first-words';
import { type Line, type Point, numberedList, pointsIn, topOf } from './lists';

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

/** A point of a list that is no stage. */
interface NoStage {
  readonly name: string;
  /** Counts from 1. */
  readonly line: number;
  /** The name of the stage it belongs to; null when that is none either. */
  readonly partOf: string | null;
}

/** What was recognised in a text: how, and the stages. */
export interface Found {
  readonly by: 'the arrows' | 'the headings' | 'the lines' | 'the list' | 'the numbered headings' | 'the numbered list' | 'the table';
  readonly stages: readonly Described[];
  /** All other points, when the stages are those of a list. */
  readonly others: readonly NoStage[];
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

interface Heading extends Line {
  readonly level: number;
}
const HIGHEST = 6;
/** "1. Plan", "Stage 2: Code" or the same with any other word before the number. */
const WITH_A_NUMBER = /^(?:(\p{L}+)\s+)?(\d+)(\s?[.):\u2013\u2014-])?\s+(\S.*)$/u;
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
/** A name that nothing stands behind. */
const wholeName = (text: string): string => seen(bare(text.split(PARTS)[0] ?? '').replace(SAYS_OPTIONAL, '').trim());
function underHeading(lines: readonly string[], all: readonly Heading[], heading: Heading, text: string): Described {
  const own = described({ at: heading.at, text });
  const rest = below(lines, all, heading);
  return { ...own, name: wholeName(text), say: own.say || commandIn(rest), optional: own.optional || OPTIONAL.test(rest), with: { ...rolesIn(rest), ...own.with } };
}

interface Numbered {
  readonly heading: Heading;
  readonly number: number;
  /** What stands behind the number. */
  readonly text: string;
  /** What stands before it: "Stage", mostly. */
  readonly word: string;
  /** "4." counts, and "10 things" may not. */
  readonly isCounted: boolean;
}
function numberOf(heading: Heading): readonly Numbered[] {
  const [, word = '', number, sign, text = ''] = WITH_A_NUMBER.exec(heading.text) ?? [];
  return number === undefined ? [] : [{ heading, number: Number(number), text, word: word.toLowerCase(), isCounted: sign !== undefined }];
}
/** When a number is missing or is there twice it has to be sure that it counts at all. */
function countsOn(row: readonly Numbered[], { number, word, isCounted }: Numbered): boolean {
  const [first, last] = [row[0], row.at(-1)];
  if (first === undefined || last === undefined) return false;
  return number === last.number + 1 || (number >= last.number && (isCounted || (word !== '' && word === first.word)));
}
/** At least two whose numbers go up from 0 or 1. */
function inARow(headings: readonly Numbered[]): readonly Numbered[] {
  const rows: Numbered[][] = [];
  for (const one of headings) {
    if (countsOn(rows.at(-1) ?? [], one)) rows.at(-1)?.push(one);
    else rows.push(one.number <= 1 ? [one] : []);
  }
  return rows.find((row) => row.length > 1) ?? [];
}

function fromNumberedHeadings(lines: readonly string[]): readonly Described[] {
  const all = headingsIn(lines);
  for (let level = 1; level <= HIGHEST; level += 1) {
    const row = inARow(all.filter((one) => one.level === level).flatMap(numberOf));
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

const cellsOf = (line: string): readonly string[] => line.trim().replace(/^\|/u, '').replace(/(?<!\\)\|$/u, '').split(/(?<!\\)\|/u).map((cell) => cell.replaceAll(String.raw`\|`, '|').trim());
/** The line below the head of a table. */
const isRule = (line: string): boolean => line.includes('|') && cellsOf(line).every((cell) => /^:?-+:?$/u.test(cell));
/** The names stand in the first column that has more than numbers, and the command of a stage in any of them. */
function fromRows(rows: readonly (readonly string[])[], line: number): readonly Described[] {
  const column = rows.map((cells) => cells.findIndex((cell) => /\p{L}/u.test(cell))).filter((at) => at >= 0).reduce((least, at) => Math.min(least, at), Infinity);
  return rows.map((cells, at) => ({ name: wholeName((cells[column] ?? '').replace(/^\d+[.)]\s+/u, '')), say: seen(commandIn(cells.join(' '))), optional: OPTIONAL.test(cells.join(' ')), with: {}, line: line + at })).filter(({ name }) => name !== '');
}
/** The first table with at least two names in it. */
function fromTable(lines: readonly string[]): readonly Described[] {
  for (let at = 1; at < lines.length; at += 1) {
    if (lines[at - 1]?.includes('|') !== true || !isRule(lines[at] ?? '')) continue;
    const begin = at + 1;
    while (lines[at + 1]?.includes('|') === true) at += 1;
    const stages = fromRows(lines.slice(begin, at + 1).map(cellsOf), begin + 1);
    if (stages.length > 1) return stages;
  }
  return [];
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

/** The stages are these points of the lists, and the others are none. */
function ofPoints(all: readonly Point[], taken: readonly Point[]): Omit<Found, 'by'> {
  const names = new Map(taken.map((one) => [one, described(one)]));
  const others = all.filter((one) => !names.has(one)).map((one) => ({ name: described(one).name, line: one.at + 1, partOf: names.get(topOf(one))?.name ?? null }));
  return { stages: [...names.values()], others: others.filter(({ name }) => name !== '') };
}
function fromNumberedList(lines: readonly string[]): Omit<Found, 'by'> {
  const all = pointsIn(lines);
  return ofPoints(all, numberedList(all.filter(({ above }) => above === null)));
}
function fromList(lines: readonly string[]): Omit<Found, 'by'> {
  const all = pointsIn(lines);
  return ofPoints(all, all.filter(({ above, number }) => above === null && number === null));
}

const alone = (way: (lines: readonly string[]) => readonly Described[]) => (lines: readonly string[]): Omit<Found, 'by'> => ({ stages: way(lines), others: [] });
/** The first of these that finds at least two stages says how the text is meant. */
const WAYS: readonly (readonly [Found['by'], (lines: readonly string[]) => Omit<Found, 'by'>])[] = [
  ['the numbered headings', alone(fromNumberedHeadings)], ['the numbered list', fromNumberedList], ['the list', fromList], ['the headings', alone(fromHeadings)], ['the table', alone(fromTable)], ['the arrows', alone(fromArrows)], ['the lines', alone(fromLines)],
];

/** The stages in a text of any kind; null when nobody would see any there. */
export function stagesInText(text: string): Found | null {
  const lines = readable(linesOf(text));
  for (const [by, way] of WAYS) {
    const found = way(lines);
    if (found.stages.length > 1) return { by, ...found };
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
