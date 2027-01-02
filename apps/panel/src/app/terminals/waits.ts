import { lastPart } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';

/** Words of the person that their agent has not heard yet. */
export type Waiting = NonNullable<TerminalView['toSend']>;
type First = NonNullable<Waiting['waitsFor']>;

/** When they go by themselves, or what has kept them back: beside the words, and where there is hardly any room. */
const WHY: Readonly<Record<First, readonly [beside: string, short: string]>> = {
  'its-turn': ['It hears this when its turn is over.', 'goes when its turn is over'],
  'your-answer': ['It asks something first.', 'goes after your answer to it'],
  'your-line': ['Your own words stand in its line. This goes after them.', 'goes after your words in its line'],
  'its-start': ['Nothing runs there. This goes when it is started again.', 'goes when it is started again'],
  asked: ['It has asked something.', 'waits for you: it has asked something'],
  stopped: ['It was stopped.', 'waits for you: it was stopped'],
  refused: ['Its service has refused.', 'waits for you: its service has refused'],
  'out-of-sight': ['Its last words are out of sight.', 'waits for you: its last words are out of sight'],
  'not-taken': ['', 'waits for you: its line has not taken it'],
};
/** Nobody knows whether the person still means them, so they go only when they say so. */
const ASKS: ReadonlySet<First | null> = new Set(['asked', 'not-taken', 'out-of-sight', 'refused', 'stopped']);

export const wantsAWord = ({ waitsFor }: Waiting): boolean => ASKS.has(waitsFor);

/** What stands beside them. */
export function whyItWaits(waiting: Waiting): string {
  const { waitsFor, refused = '' } = waiting;
  if (waitsFor === null) return 'It is on its way.';
  const why = WHY[waitsFor][0] || refused;
  return wantsAWord(waiting) ? `${why} Send this now?` : why;
}

/** What they are, in one line: of a message about places in a file how many those are, and what the person says about all of them. */
export function inOneLine({ words, remarks }: Pick<Waiting, 'remarks' | 'words'>): string {
  if (remarks === undefined) return words;
  const { length } = remarks.ids;
  return `${length === 1 ? '1 note' : `${length} notes`} on ${lastPart(remarks.path)}${remarks.words === '' ? '' : `: ${remarks.words}`}`;
}

/** Enough to see which words they are. */
const MOST_IN_THE_LIST = 40;
const beginning = (words: string): string => (words.length > MOST_IN_THE_LIST ? `${words.slice(0, MOST_IN_THE_LIST).trimEnd()}\u2026` : words);
/** The same for the list, where nobody can do anything about it. */
export const waitingInTheList = (waiting: Waiting): string => `\u201C${beginning(inOneLine(waiting))}\u201D ${waiting.waitsFor === null ? 'is on its way' : WHY[waiting.waitsFor][1]}`;
/** And where they can. */
export const WHERE_IT_WAITS = 'You have sent this to its agent. Take it back, or send it now, on its card or in the line below a file';
