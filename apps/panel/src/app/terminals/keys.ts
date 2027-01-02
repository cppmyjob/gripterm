import { isMain, onAMac } from '../look/this-system';

/** What a person can ask the window for without a mouse. */
export type Action =
  | { readonly kind: 'board' | 'bring-back' | 'close' | 'close-finished' | 'dismiss' | 'files' | 'full-width' | 'give-path' | 'new' | 'next-part' | 'next-waiting' | 'remark' | 'rename' | 'settings' | 'shut-file' }
  | { readonly kind: 'go'; readonly place: number }
  /** The terminal in front changes its place in the list. */
  | { readonly kind: 'move'; readonly way: 'down' | 'up' };

/** Alt with B, D, H, L, M, O, P, R, T, V, W and Y is taken: the agents use it themselves. They use F too, for a word forward, but Ctrl and the right arrow do that in all of them. */
const NAMED: Readonly<Record<string, Action>> = {
  KeyA: { kind: 'board' },
  KeyJ: { kind: 'next-waiting' },
  KeyN: { kind: 'new' },
  KeyE: { kind: 'rename' },
  KeyX: { kind: 'close' },
  KeyZ: { kind: 'bring-back' },
  KeyS: { kind: 'dismiss' },
  KeyF: { kind: 'files' },
  KeyK: { kind: 'full-width' },
  KeyI: { kind: 'give-path' },
  KeyC: { kind: 'remark' },
  PageUp: { kind: 'move', way: 'up' },
  PageDown: { kind: 'move', way: 'down' },
};
/** Not the numbers on the right: with Alt they type a sign by its code. */
const PLACE = /^Digit(\d)$/u;
/** They stand on the keyboard as they are counted: 0 comes after 9. */
const TENTH = 9;
/** What a browser does with a text by itself: marks all, copies, pastes, cuts, takes back. */
const EDITS = 'acvxyz';
/** And what a Mac does with every window: it ends the program, hides it and puts it away. */
const OF_A_MAC = 'hmq';
/** A Mac keyboard has them only together with another key. */
const ARROWS: Readonly<Record<string, string>> = { ArrowUp: 'PageUp', ArrowDown: 'PageDown' };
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

const withShift = (code: string): Action | null => (code === 'KeyX' ? { kind: 'close-finished' } : null);
/** It goes round as in many programs. */
const alone = (code: string): Action | null => (code === 'F6' ? { kind: 'next-part' } : null);

/** Ctrl and Cmd are held together where Windows has Alt. Everything with Ctrl alone is for the agent. */
function onTheMac(event: KeyboardEvent): Action | null {
  const { code, altKey, ctrlKey, metaKey, shiftKey } = event;
  if (altKey) return null;
  if (ctrlKey && metaKey) return shiftKey ? withShift(code) : withAlt(ARROWS[code] ?? code);
  if (ctrlKey || shiftKey) return null;
  return metaKey ? withCtrl(event) : alone(code);
}

function onWindows(event: KeyboardEvent): Action | null {
  const { code, altKey, ctrlKey } = event;
  if (event.metaKey) return null;
  if (event.shiftKey) return altKey && !ctrlKey ? withShift(code) : null;
  // Ctrl with Alt is AltGr, and that types letters on many keyboards.
  if (altKey === ctrlKey) return altKey ? null : alone(code);
  return ctrlKey ? withCtrl(event) : withAlt(code);
}

/** Null when the key is not ours and goes to the agent. */
export const actionOf = (event: KeyboardEvent): Action | null => (onAMac() ? onTheMac(event) : onWindows(event));

/** The browser would do something with this letter that is none of the harmless ones. */
const opens = (letter: string | null, harmless: string): boolean => letter !== null && !harmless.includes(letter);

/**
 * A browser would close the window, or open another one beside it, and then closing
 * this one would end nobody. What edits a text or makes it larger stays with it.
 */
export function belongsToTheBrowser(event: KeyboardEvent): boolean {
  const { code, altKey, shiftKey } = event;
  if (altKey) return false;
  if (OPENS_SOMETHING.test(code)) return true;
  if (code === 'Escape') return shiftKey;
  if (!isMain(event)) return false;
  if (onAMac()) return opens(letterOf(event), shiftKey ? 'vz' : `${EDITS}${OF_A_MAC}`);
  if (code === 'Delete') return shiftKey;
  return opens(letterOf(event), shiftKey ? 'v' : EDITS);
}
