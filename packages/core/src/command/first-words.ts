/** Whatever is longer belongs into a file. The whole command line of Windows has room for four times as much. */
const MOST = 8000;

/** The person has read them in one order, and the agent would get them in another one. */
const TURNS_ROUND = /[\u202A-\u202E\u2066-\u2069]/u;
const ENDS_A_ROW = /\r\n?|[\u0085\u2028\u2029]/gu;
/**
 * A sign that is seen, a row or a tab; or anything else, and that goes. What joins letters
 * and pictures or chooses the look of one stays only there, once: a row of them can hide a text.
 */
const SEEN_OR_NOT = /([^\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Cs}][\uFE0E\uFE0F]?(?:[\u200C\u200D](?=[^\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Cs}]))?|[\n\t])|./gsu;

/**
 * What a new agent gets to begin with, as the person has seen it: without the signs that
 * nobody sees. Or why it cannot be given, for whoever has written it.
 */
export function asWords(text: string): { readonly words: string } | { readonly refused: string } {
  if (TURNS_ROUND.test(text)) return { refused: 'These words hold hidden signs that change their order on the screen. Write them without these signs.' };
  const words = text.replaceAll(ENDS_A_ROW, '\n').replaceAll(SEEN_OR_NOT, '$1').trim();
  return words.length > MOST ? { refused: `At most ${MOST} signs can go with the start. Write the task into a file and name that file here.` } : { words };
}
