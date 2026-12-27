/** What the list has room for. */
const LONGEST_NAME = 60;

/** Counts what a person sees as one sign: some are made of several. */
const signs = new Intl.Segmenter('en', { granularity: 'grapheme' });

const cut = (text: string, most: number): string => Array.from(signs.segment(text), ({ segment }) => segment).slice(0, most).join('').trimEnd();

const lastPartOf = (folder: string): string => folder.split(/[\\/]/u).findLast((part) => part !== '') ?? 'terminal';

/** The name a person wrote, or the name of the folder; and a number when somebody has it already. */
export function nameFor(wanted: string, folder: string, taken: readonly string[]): string {
  const written = wanted.trim();
  const name = written === '' ? lastPartOf(folder) : written;
  const others = new Set(taken.map((other) => other.toLowerCase()));
  for (let number = 1; ; number += 1) {
    const ending = number === 1 ? '' : ` ${number}`;
    const candidate = `${cut(name, LONGEST_NAME - ending.length)}${ending}`;
    if (!others.has(candidate.toLowerCase())) return candidate;
  }
}
