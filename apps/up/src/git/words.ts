/** Git tells how far it is, again and again in the same line. */
const HOW_FAR = /^(?:remote: )?(?:Auto packing|Compressing objects|Counting objects|Delta compression|Enumerating objects|Filtering content|Receiving objects|Resolving deltas|Total \d|Unpacking objects|Updating files|Writing objects)/u;
// eslint-disable-next-line no-control-regex -- that is what a colour begins with
const COLOURS = /\u001B\[[\d;]*[A-Za-z]/gu;
/** Somebody may have written a password into the address of a server, and these words are shown and written down. */
const A_PASSWORD = /(\w+:\/\/)(?:[^\s/@:]*:\S*@|[^\s/]*@)/gu;
/** What came last says why. */
const MOST_LINES = 12;
const LONGEST_LINE = 300;

/** What a line says in the end: before that it was written over. */
const asRead = (line: string): string => (line.split('\r').findLast((part) => part.trim() !== '') ?? '').replaceAll(COLOURS, '').replaceAll(A_PASSWORD, '$1').trimEnd().slice(0, LONGEST_LINE);

/** Everything git has said, as a person can read it afterwards. */
export const inWords = (said: string): string => said.split('\n').map(asRead).filter((line) => line.trim() !== '' && !HOW_FAR.test(line)).slice(-MOST_LINES).join('\n');

/** What git says at this moment; null when there is nothing in this piece. */
export const lastWords = (piece: string): string | null => piece.split(/[\r\n]/u).map(asRead).findLast((line) => line.trim() !== '') ?? null;
