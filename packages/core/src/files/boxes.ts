/** A line of a list that begins with a box, up to the box itself. The list may be quoted. */
const BOX = /^((?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+\[)([ x])\]\s/iu;
/** What follows the signs is a language, and none when they close what was opened before. */
const FENCE = /^\s*(`{3,}(?=[^`]*$)|~{3,})\s*(\S?)/u;
const QUOTED = /^\s*>/u;

/** What is an example until it is closed. */
interface Fence {
  readonly signs: string;
  /** So many signs of a quotation stand before it. */
  readonly depth: number;
}

/** What stands in a quotation that deep, and how deep it really is. */
function unquoted(line: string, most: number): { readonly rest: string; readonly depth: number } {
  let [rest, depth] = [line, 0];
  for (; depth < most && QUOTED.test(rest); depth += 1) rest = rest.replace(QUOTED, '');
  return { rest, depth };
}

function fenceIn(text: string): { readonly signs: string; readonly closes: boolean } | null {
  const [, signs, language] = FENCE.exec(text) ?? [];
  return signs === undefined ? null : { signs, closes: language === '' };
}

/** The fence that is open after this line. It is closed by the same signs and by no fewer, in the same quotation, or by the end of that. */
function fenceAfter(line: string, open: Fence | null): Fence | null {
  const { rest, depth } = unquoted(line, open?.depth ?? Infinity);
  const fence = fenceIn(rest);
  if (open?.depth === depth) return fence?.closes === true && fence.signs.startsWith(open.signs) ? null : open;
  return fence === null ? null : { signs: fence.signs, depth };
}

/** The lines, and which of them are a box. What stands between fences is an example. */
function boxes(text: string): { readonly lines: readonly string[]; readonly found: ReadonlyMap<number, RegExpExecArray> } {
  const lines = text.split('\n');
  const found = new Map<number, RegExpExecArray>();
  let fence: Fence | null = null;
  for (const [at, line] of lines.entries()) {
    fence = fenceAfter(line, fence);
    const box = fence === null ? BOX.exec(line) : null;
    if (box !== null) found.set(at, box);
  }
  return { lines, found };
}

/** How many boxes a text has and how many of them are ticked; null when it has none. */
export function boxesIn(text: string): { readonly ticked: number; readonly all: number } | null {
  const all = [...boxes(text).found.values()];
  return all.length === 0 ? null : { ticked: all.filter(([, , sign]) => sign !== ' ').length, all: all.length };
}

/** The text with the box of this line ticked or not. One sign is another one, and nothing else. Null when there is no box. */
export function ticked(text: string, line: number, on: boolean): string | null {
  const { lines, found } = boxes(text);
  const [, before] = found.get(line) ?? [];
  if (before === undefined) return null;
  return lines.map((written, at) => (at === line ? `${before}${on ? 'x' : ' '}${written.slice(before.length + 1)}` : written)).join('\n');
}
