import { Pipe, type PipeTransform, signal } from '@angular/core';
import type { SystemName } from '@gripterm/protocol';

/** On which system the program runs. It says so with its first letter, and the page is on the same computer. */
export const system = signal<SystemName>('windows');
export const onAMac = (): boolean => system() === 'mac';

/** Where Windows has Alt a Mac has both Ctrl and Cmd: Option begins an accent there, and most of the others belong to the Mac itself. */
const WITH_ALT = /^Alt\+(Shift\+)?(.+)$/u;
const ON_A_MAC: Readonly<Record<string, string>> = { 'Ctrl+,': '\u2318,', 'Ctrl+S': '\u2318S', 'Ctrl+click': '\u2318click', F6: 'fn F6', F2: 'fn F2', Delete: '\u2318\u232B', 'Shift+Enter': '\u21E7Enter', 'Shift+\u2190 \u2191 \u2193 \u2192': '\u21E7\u2190 \u2191 \u2193 \u2192' };

/** Keys as the person finds them on their keyboard, by how Windows calls them. */
export function keysOf(keys: string): string {
  if (!onAMac()) return keys;
  const [, shift = '', key] = WITH_ALT.exec(keys) ?? [];
  return key === undefined ? ON_A_MAC[keys] ?? keys : `\u2303${shift === '' ? '' : '\u21E7'}\u2318${key}`;
}

/** The same for a template. The system is known only after the page is there. */
@Pipe({ name: 'keys', pure: false })
export class Keys implements PipeTransform {
  public readonly transform = keysOf;
}

/** Where a file goes that somebody throws away. */
export const binName = (): string => (onAMac() ? 'Trash' : 'Recycle Bin');
/** What copies the path of a file outside of this window, and what pastes it here. */
export const howToCopyAPath = (): string => (onAMac() ? 'In the Finder \u2325\u2318C copies its path, and here \u2318V pastes it.' : 'In the Explorer Ctrl+Shift+C copies its path, and here Ctrl+V pastes it.');

/** The key that makes a click on a path a wish to open it, and that saves a file. On a Mac a click with Ctrl is that of the right button. */
export const isMain = ({ ctrlKey, metaKey }: Pick<MouseEvent, 'ctrlKey' | 'metaKey'>): boolean => (onAMac() ? metaKey && !ctrlKey : ctrlKey);
/** With this one the mouse is for the window and not for an agent that listens to it. On a Mac the terminal knows only Option for that. */
export const isForTheWindow = ({ altKey, shiftKey }: Pick<MouseEvent, 'altKey' | 'shiftKey'>): boolean => (onAMac() ? altKey : shiftKey);
/** The keys that are held while somebody goes through the terminals. */
export const isHeld = (key: string): boolean => (onAMac() ? key === 'Control' || key === 'Meta' : key === 'Alt');
