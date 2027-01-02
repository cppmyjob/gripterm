/** No letter and no number, and it takes one place in the text. */
const SIGN = /[\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]|(?!\p{L})[\u0080-\uFFFF]/gu;
/** What a key, a paste or the mouse sends after Escape. None of that was written by anybody. */
const REST_OF_A_KEY = /^(?:\[[\x30-\x3F]*[\x20-\x2F]*[\x40-\x7E]|O[\x40-\x7E]|[^[O])?/u;
const ESCAPE = '\u001B';
const DOWN = 1;
const UP = 0;
const NOTHING = 0;
const SHIFT = 16;

/** How a terminal tells the console of Windows of a key: which one, where it lies, its sign, down or up, what is held with it, how many times. */
const pressed = (key: string, sign: number, held = NOTHING): string => [DOWN, UP].map((way) => `\u001B[${key};${sign};${way};${held};1_`).join('');
/** By its numbers in Windows. */
const THE_KEY_ESCAPE = pressed('27;1', ESCAPE.charCodeAt(0));
/** Enter with Shift, and the sign of a new row: whether an agent goes by the key or by the sign, it is the end of nothing. */
const A_NEW_ROW = pressed('13;28', '\n'.charCodeAt(0), SHIFT);
/** What stands before a text that is pasted. */
const PASTES = '[200~';

const asEvents = (words: string): string => words.replace(SIGN, (sign) => pressed('0;0', sign.charCodeAt(0)));
function afterEscape(text: string): string {
  const [key = ''] = REST_OF_A_KEY.exec(text) ?? [];
  const words = asEvents(text.slice(key.length));
  return key + (key === PASTES ? words.replaceAll(/\r\n?|\n/gu, A_NEW_ROW) : words);
}

/**
 * Text as the console of Windows has to get it.
 *
 * A sign that is on no key of the keyboard it would turn into Alt and a number. Agents
 * that listen for keys throw that away, and the sign is lost without a word. Which keyboard
 * that is changes with the language the person has chosen: a Russian one has no brackets and
 * no quotation marks for code. So every sign goes as an event.
 *
 * Nor does every agent hear that a text is pasted. Codex 0.129.0 gets its letters as if they
 * were typed, and Enter at the end of a row may send that row alone. So a new row in such a
 * text is an event too, of a key that sends nothing in any of them. It is none with a letter:
 * Codex asks the keyboard of the window in front which letter that is, and on a Russian one
 * J is another one.
 *
 * Once the console has got one it takes Escape alone for the beginning of the next, and
 * waits for the rest: the key would do nothing any more. From then on that is an event too.
 */
export class Keys {
  private _knowsEvents = false;

  public from(text: string): string {
    const written = text.split(ESCAPE).map((part, place) => (place === 0 ? asEvents(part) : afterEscape(part))).join(ESCAPE);
    this._knowsEvents ||= written !== text;
    return this._knowsEvents && written.endsWith(ESCAPE) ? written.slice(0, -1) + THE_KEY_ESCAPE : written;
  }
}
