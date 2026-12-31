import { ApplicationRef, DOCUMENT, DestroyRef, inject } from '@angular/core';
import { belongsToTheBrowser } from '../terminals/keys';
import { isHeld } from './this-system';

/** What the page makes of what the whole window hears. */
interface Hears {
  /** What is pressed now was meant for something that is not there any more. */
  readonly isDeaf: () => boolean;
  /** True when this key was one for the window. What it means is done by then, and nobody else hears of it. */
  readonly acts: (event: KeyboardEvent) => boolean;
  /** The first press of a double click has brought something else under the mouse, and the second one is not for that. */
  readonly isStray: (event: MouseEvent) => boolean;
  /** Alt was let go, maybe in another window. */
  readonly letGo: () => void;
  /** Something would be lost with the window. */
  readonly isLost: () => boolean;
}

/** Where somebody writes a text. The keys of an editor are its own, also those a browser would take. */
const writes = (target: EventTarget | null): boolean => target instanceof Element && target.closest('.cm-editor') !== null;
/** Keys that press something or leave it. */
const ACTS: ReadonlySet<string> = new Set(['Enter', 'Escape', ' ']);
/**
 * A key is held, and what it did has taken the keyboard somewhere else. There it must not
 * press what nobody has read yet, or go on to an agent. Tab goes on: it moves by itself.
 */
const hasStrayed = ({ key, target }: KeyboardEvent, began: EventTarget | null): boolean => target !== began && (ACTS.has(key) || (target instanceof Element && target.closest('g-screen-view') !== null));

/** Before anything on the page hears a key, the terminal above all: it would give it to the agent. */
export function hearTheWindow({ isDeaf, acts, isStray, letGo, isLost }: Hears): void {
  const { defaultView: window } = inject(DOCUMENT);
  const app = inject(ApplicationRef);
  // What a key or a click has changed is on the page before the next key comes. Otherwise a name
  // that is typed quickly begins in the terminal and ends in its field.
  const draw = (): void => { app.tick(); };
  // Neither the browser nor anybody on the page hears of it.
  const take = (event: Event): void => { event.preventDefault(); event.stopPropagation(); };
  let began: EventTarget | null = null;
  const pressed = (event: KeyboardEvent): void => {
    if (!event.repeat) began = event.target;
    if (hasStrayed(event, began) || isDeaf()) { take(event); return; }
    if ((belongsToTheBrowser(event) && !writes(event.target)) || event.key === 'Alt') event.preventDefault();
    if (!acts(event)) return;
    take(event);
    draw();
  };
  // Alt that is let go would take the keys to the menu of the browser.
  const released = (event: KeyboardEvent): void => {
    if (!isHeld(event.key)) return;
    event.preventDefault();
    letGo();
  };
  const leaving = (event: Event): void => { if (isLost()) event.preventDefault(); };
  // What the editor has not taken for itself.
  const left = (event: KeyboardEvent): void => {
    if (belongsToTheBrowser(event)) event.preventDefault();
    draw();
  };
  // The browser would open a file in a window of its own, and so do some things in its menu. Then closing this one ends nothing.
  const refused = (event: Event): void => { event.preventDefault(); };
  // Whoever takes what is dragged has said so by now. The mouse shows that nobody else does.
  const dragged = (event: DragEvent): void => {
    const given = event.defaultPrevented ? null : event.dataTransfer;
    refused(event);
    if (given) given.dropEffect = 'none';
  };
  const stray = (event: MouseEvent): void => { if (isStray(event)) take(event); };
  const gone = new AbortController();
  const hear = <Kind extends keyof WindowEventMap>(kind: Kind, heard: (event: WindowEventMap[Kind]) => void, isBeforeOthers = false): void => { window?.addEventListener(kind, heard, { capture: isBeforeOthers, signal: gone.signal }); };
  hear('keydown', pressed, true);
  hear('keyup', released, true);
  hear('keydown', left);
  // Alt is let go in another window, and nobody hears of it here.
  hear('blur', letGo);
  for (const press of ['mousedown', 'mouseup', 'click', 'dblclick'] as const) hear(press, stray, true);
  hear('click', draw);
  hear('beforeunload', leaving);
  hear('dragover', dragged);
  hear('drop', refused);
  hear('contextmenu', refused);
  inject(DestroyRef).onDestroy(() => { gone.abort(); });
}
