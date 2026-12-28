/** Nothing of the plain keyboard, no letter, and one place in the text. */
const SIGN = /(?!\p{L})[\u0080-\uFFFF]/gu;
const DOWN = 1;
const UP = 0;

/** How a terminal tells the console of Windows of a key: which one, where it lies, its sign, down or up, what is held with it, how many times. */
const event = (code: number, way: number): string => `\u001B[0;0;${code};${way};0;1_`;

/**
 * Text as the console of Windows has to get it.
 *
 * A sign that is on no key of the keyboard it would turn into Alt and a number. Agents
 * that listen for keys throw that away, and the sign is lost without a word.
 */
export const asKeys = (text: string): string => text.replace(SIGN, (sign) => {
  const code = sign.charCodeAt(0);
  return event(code, DOWN) + event(code, UP);
});
