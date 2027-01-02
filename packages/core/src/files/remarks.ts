/** What the person has written about a place in a file, as long as no agent has it. */
export interface Remark {
  /** Tells it from all others, also from those that have gone. */
  readonly id: number;
  /** The first and the last line of that place when it was written, counted from one. */
  readonly from: number;
  readonly to: number;
  /** These lines as they were then. By them the place is found again when somebody has written into the file. */
  readonly lines: readonly string[];
  /** What was marked there, as the person has seen it. */
  readonly quote: string;
  /** So often the same stands before it in those lines. */
  readonly skips: number;
  readonly words: string;
}

/** Nobody sends more about one file, and nobody finds their way among more. */
export const MOST_REMARKS = 50;

/** Where that is in the file now. */
export interface Lying {
  readonly from: number;
  readonly to: number;
}

const plain = (line: string): string => line.replaceAll(/\s+/gu, ' ').trim();

/** Where each of them is in this text: the nearest place where all its lines stand, whatever blanks are in them. Null when there is none, because somebody has changed them. */
export function findRemarks(remarks: readonly Remark[], text: string): readonly (Lying | null)[] {
  const now = text.split('\n').map(plain);
  return remarks.map(({ from, lines }) => {
    const wanted = lines.map(plain);
    const all = now.flatMap((_line, at) => (wanted.every((line, place) => now[at + place] === line) ? [at + 1] : []));
    const [nearest] = all.toSorted((one, other) => Math.abs(one - from) - Math.abs(other - from));
    return nearest === undefined ? null : { from: nearest, to: nearest + lines.length - 1 };
  });
}

const linesOf = ({ from, to }: Lying): string => (from === to ? `line ${from}` : `lines ${from}-${to}`);
const withCapital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** A tab is a key for some agents and not a sign, and others make these of it. */
const TAB = '    ';

/** One message with all of them, as an agent can go through it one by one. What the person says about the whole of it comes first. */
export function remarksInWords(path: string, remarks: readonly Remark[], { text, words }: { readonly text: string; readonly words: string }): string {
  const places = findRemarks(remarks, text);
  const all = remarks.map((remark, at) => ({ remark, now: places[at] ?? null })).toSorted((one, other) => (one.now ?? one.remark).from - (other.now ?? other.remark).from);
  const said = all.map(({ remark, now }, at) => {
    const where = now === null ? `This place has changed since. It was ${linesOf(remark)}` : withCapital(linesOf(now));
    return [`${at + 1}. ${where}:`, ...remark.quote.split('\n').map((row) => `> ${row}`.trimEnd()), remark.words.trim()].join('\n');
  });
  const head = `Notes on ${path}, ${remarks.length === 1 ? '1 place. Find it and do what it says.' : `${remarks.length} places. Find each one and do what it says.`}`;
  return [...(words.trim() === '' ? [] : [words.trim()]), head, ...said].join('\n\n').replaceAll('\t', TAB);
}
