/** What a person can ask the window for without a mouse. */
export type Action =
  | { readonly kind: 'bring-back' | 'close' | 'close-finished' | 'dismiss' | 'files' | 'full-width' | 'give-path' | 'new' | 'next-part' | 'next-waiting' | 'rename' | 'settings' | 'shut-file' }
  | { readonly kind: 'go'; readonly place: number }
  /** The terminal in front changes its place in the list. */
  | { readonly kind: 'move'; readonly way: 'down' | 'up' };

/** Alt with B, D, H, L, M, O, P, R, T, V, W and Y is taken: the agents use it themselves. They use F too, for a word forward, but Ctrl and the right arrow do that in all of them. */
const NAMED: Readonly<Record<string, Action>> = {
  KeyJ: { kind: 'next-waiting' },
  KeyN: { kind: 'new' },
  KeyE: { kind: 'rename' },
  KeyX: { kind: 'close' },
  KeyZ: { kind: 'bring-back' },
  KeyS: { kind: 'dismiss' },
  KeyF: { kind: 'files' },
  KeyK: { kind: 'full-width' },
  KeyI: { kind: 'give-path' },
  PageUp: { kind: 'move', way: 'up' },
  PageDown: { kind: 'move', way: 'down' },
};
/** Not the numbers on the right: with Alt they type a sign by its code. */
const PLACE = /^Digit(\d)$/u;
/** They stand on the keyboard as they are counted: 0 comes after 9. */
const TENTH = 9;
/** What a browser does with a text by itself: marks all, copies, pastes, cuts, takes back. */
const EDITS = 'acvxyz';
/** Its help, its search, its tools. Loading the page again and filling the screen are not among them. */
const OPENS_SOMETHING = /^F(?:[1-46-9]|1[02])$/u;

/**
 * The letter a browser and an agent go by. It is the one a person means, wherever it is
 * on their keyboard. A keyboard without Latin letters has them by their place.
 */
export function letterOf({ code, key }: KeyboardEvent): string | null {
  if (/^[a-z]$/iu.test(key)) return key.toLowerCase();
  return /^Key([A-Z])$/u.exec(code)?.[1]?.toLowerCase() ?? null;
}

/** Some keyboards have a letter there, and Ctrl with a letter is for the agent. */
const withCtrl = (event: KeyboardEvent): Action | null => (event.code === 'Comma' && letterOf(event) === null ? { kind: 'settings' } : null);

function withAlt(code: string): Action | null {
  const place = PLACE.exec(code)?.[1];
  if (place === undefined) return NAMED[code] ?? null;
  return { kind: 'go', place: place === '0' ? TENTH : Number(place) - 1 };
}

/** Null when the key is not ours and goes to the agent. */
export function actionOf(event: KeyboardEvent): Action | null {
  const { code, altKey, ctrlKey } = event;
  if (event.metaKey) return null;
  if (event.shiftKey) return code === 'KeyX' && altKey && !ctrlKey ? { kind: 'close-finished' } : null;
  // Ctrl with Alt is AltGr, and that types letters on many keyboards. F6 goes round as in many programs.
  if (altKey === ctrlKey) return code === 'F6' && !altKey ? { kind: 'next-part' } : null;
  return ctrlKey ? withCtrl(event) : withAlt(code);
}

/**
 * A browser would close the window, or open another one beside it, and then closing
 * this one would end nobody. What edits a text or makes it larger stays with it.
 */
export function belongsToTheBrowser(event: KeyboardEvent): boolean {
  const { code, ctrlKey, altKey, shiftKey } = event;
  if (altKey) return false;
  if (OPENS_SOMETHING.test(code)) return true;
  if (code === 'Escape') return shiftKey;
  if (!ctrlKey) return false;
  if (code === 'Delete') return shiftKey;
  const letter = letterOf(event);
  return letter !== null && (shiftKey ? letter !== 'v' : !EDITS.includes(letter));
}
