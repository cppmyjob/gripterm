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
const CLOSES_OR_LEAVES: ReadonlySet<string> = new Set(['KeyW', 'KeyN', 'KeyT']);
/** With Ctrl and Shift nearly every letter opens something of the browser. V pastes, and that is wanted. */
const OPENS_SOMETHING = /^(?:Key[A-UW-Z]|Delete)$/u;

/** Null when the key is not ours and goes to the agent. */
export function actionOf({ code, altKey, ctrlKey, shiftKey, metaKey }: KeyboardEvent): Action | null {
  // Ctrl with Alt is AltGr, and that types letters on many keyboards.
  if (!altKey || ctrlKey || shiftKey || metaKey) return null;
  const place = PLACE.exec(code)?.[1];
  if (place === undefined) return LETTERS[code] ?? null;
  return { kind: 'go', place: place === '0' ? TENTH : Number(place) - 1 };
}

/** A browser would close the window or open another one, and every agent would stop because of a habit. */
export const belongsToTheBrowser = ({ code, ctrlKey, altKey, shiftKey }: KeyboardEvent): boolean => ctrlKey && !altKey && (CLOSES_OR_LEAVES.has(code) || (shiftKey && OPENS_SOMETHING.test(code)));
