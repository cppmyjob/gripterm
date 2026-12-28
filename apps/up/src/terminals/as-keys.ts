/** Nothing of the plain keyboard, no letter, and one place in the text. */
const SIGN = /(?!\p{L})[\u0080-\uFFFF]/gu;
const ESCAPE = '\u001B';
const DOWN = 1;
const UP = 0;

/** How a terminal tells the console of Windows of a key: which one, where it lies, its sign, down or up, what is held with it, how many times. */
const pressed = (key: string, sign: number): string => [DOWN, UP].map((way) => `\u001B[${key};${sign};${way};0;1_`).join('');
/** By its numbers in Windows. */
const THE_KEY_ESCAPE = pressed('27;1', ESCAPE.charCodeAt(0));

/**
 * Text as the console of Windows has to get it.
 *
 * A sign that is on no key of the keyboard it would turn into Alt and a number. Agents
 * that listen for keys throw that away, and the sign is lost without a word. So such a sign
 * goes as an event.
 *
 * Once the console has got one it takes Escape alone for the beginning of the next, and
 * waits for the rest: the key would do nothing any more. From then on that is an event too.
 */
export class Keys {
  private _knowsEvents = false;

  public from(text: string): string {
    const written = text.replace(SIGN, (sign) => pressed('0;0', sign.charCodeAt(0)));
    this._knowsEvents ||= written !== text;
    return this._knowsEvents && written.endsWith(ESCAPE) ? written.slice(0, -1) + THE_KEY_ESCAPE : written;
  }
}
