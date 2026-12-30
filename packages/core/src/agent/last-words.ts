/** The last two paragraphs: what was asked earlier the agent has answered itself, or it goes on without it. */
const LAST = 2;
/** So many signs stand in two lines of the list, also beside its scroll bar and whatever the letters: Latin ones leave a little room, Cyrillic ones hardly any. */
const ROOM = 70;
/** A sign of the east is as wide as two others, and so is a picture. */
const WIDE = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF01-\uFF60\p{Extended_Pictographic}]/u;
/** Where no space comes for so long nobody writes them, and it is cut between two signs. */
const LONGEST_WORD = 20;
/** One of the east needs no space after it. The others count where a word ends, so an address, a name or a piece of code asks nothing. */
const ASKS = /\uFF1F|[?\u061F](?=["'\u00BB\u201D\u2019)\]*_.!\u2026?]*(?:\s|$))/gu;
/** What closes a sentence after its sign. */
const CLOSES = /^["'\u00BB\u201D\u2019)\]*_.!\u2026?]*/u;

/** As a person counts them: a letter with its accents is one, and so is a picture made of several. */
const signsOf = (text: string): readonly string[] => [...new Intl.Segmenter('en').segment(text)].map(({ segment }) => segment);

/** As many of these signs as there is room for. Three dots stand for the rest, after a whole word where there is one. */
function fitted(signs: readonly string[]): readonly string[] {
  let room = ROOM;
  const next = signs.findIndex((sign) => {
    room -= WIDE.test(sign) ? 2 : 1;
    return room < 0;
  });
  if (next === -1) return signs;
  const kept = signs.slice(0, next);
  const begun = kept.toReversed().indexOf(' ');
  return [...kept.slice(0, begun === -1 || begun > LONGEST_WORD ? -1 : -begun - 1), '\u2026'];
}

/** The end of a text, as much of it as there is room for: what is asked stands there. */
const endOf = (text: string): string => fitted(signsOf(text).toReversed()).toReversed().join('');

/** Agents go to a folder first when their work lies in another one. That way is long, and says nothing of what they are about to do there. Not when another command finds the folder: that one runs too. A long way may be broken at a hyphen. */
const GOES_THERE = /^(?:(?:cd|pushd|Set-Location)(?: (?:\/d|-\w+))? (?:"[^"$`]*"|'[^']*'|[^\s"'&;$`()|<>]+(?:(?<=-) [^\s"'&;$`()|<>]+)*)\s*(?:&&|;)\s*)+(?=\S)/iu;

/** What a command does, without the way to where it does it. */
export const whatRuns = (command: string): string => command.replace(GOES_THERE, '');

/** How an answer begins, as much of it as there is room for. That is where agents say what has come of it. */
export const beginningOf = (paragraphs: readonly string[]): string => fitted(signsOf(paragraphs.join(' '))).join('');

/** What an agent asks with its last words, or null when it asks nothing. The question stands at the end. */
export function questionIn(paragraphs: readonly string[]): string | null {
  for (const paragraph of paragraphs.slice(-LAST).reverse()) {
    const last = [...paragraph.matchAll(ASKS)].at(-1);
    if (last !== undefined) return endOf(paragraph.slice(0, last.index + 1) + (CLOSES.exec(paragraph.slice(last.index + 1))?.[0] ?? ''));
  }
  return null;
}
