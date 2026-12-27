/** What a person can ask the window for without a mouse. */
export type Action =
  | { readonly kind: 'close' | 'new' | 'next-waiting' | 'rename' }
  | { readonly kind: 'go'; readonly place: number };

/** Alt with R and with W are taken: the agents use them themselves. */
const LETTERS: Readonly<Record<string, Action>> = {
  KeyJ: { kind: 'next-waiting' },
  KeyN: { kind: 'new' },
  KeyE: { kind: 'rename' },
  KeyX: { kind: 'close' },
};
/** Not the numbers on the right: with Alt they type a sign by its code. */
const PLACE = /^Digit(\d)$/u;
/** They stand on the keyboard as they are counted: 0 comes after 9. */
const TENTH = 9;
/** What a browser does with a text by itself. */
const EDITS: ReadonlySet<string> = new Set(['KeyA', 'KeyC', 'KeyV', 'KeyX', 'KeyY', 'KeyZ']);
/** Its help, its search, its tools. Loading the page again and filling the screen are not among them. */
const OPENS_SOMETHING = /^F(?:[1-46-9]|1[02])$/u;

/** Null when the key is not ours and goes to the agent. */
export function actionOf({ code, altKey, ctrlKey, shiftKey, metaKey }: KeyboardEvent): Action | null {
  // Ctrl with Alt is AltGr, and that types letters on many keyboards.
  if (!altKey || ctrlKey || shiftKey || metaKey) return null;
  const place = PLACE.exec(code)?.[1];
  if (place === undefined) return LETTERS[code] ?? null;
  return { kind: 'go', place: place === '0' ? TENTH : Number(place) - 1 };
}

/**
 * A browser would close the window, or open another one beside it, and then closing
 * this one would end nobody. What edits a text or makes it larger stays with it.
 */
export function belongsToTheBrowser({ code, ctrlKey, altKey, shiftKey }: KeyboardEvent): boolean {
  if (altKey) return false;
  if (OPENS_SOMETHING.test(code)) return true;
  if (code === 'Escape') return shiftKey;
  if (!ctrlKey) return false;
  if (code === 'Delete') return shiftKey;
  return code.startsWith('Key') && (shiftKey ? code !== 'KeyV' : !EDITS.has(code));
}
