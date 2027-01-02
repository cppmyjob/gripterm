import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import type { Lines } from '../files/lines';
import type { OnTheScreen } from '../files/remarks/words-in';

/** The file that is open, by what takes the keyboard in it. */
const THE_FILE = 'g-files .cm-content, g-files .sheet[tabindex]';
/** The line to write to the agent when the file covers its terminal. Otherwise it stands below the file, for what is noted there. */
const FOR_THE_TERMINAL = 'g-files.wide g-reply';
/** The parts of the window from the left to the right. Such a line has the place of a terminal that is covered, and so has the form for a new one. What the program asks the person stands below the terminal. */
const PARTS = [`g-new-terminal input[name=name], ${FOR_THE_TERMINAL} input, g-screen-view textarea`, 'g-writes-on-bar .main', 'g-files .pile button, g-files .pile input', THE_FILE, 'g-files:not(.wide) g-reply input'];

/** Which part of the window the person is in. The terminal takes the keyboard only when nobody is among the files. */
@Injectable()
export class Attention {
  public readonly amongFiles = signal(false);
  /** The keyboard goes to the file as soon as it can be read. */
  public readonly wantsTheFile = signal(false);
  /** When the person has pressed a key the last time that was none for the window. */
  public keyAt = -Infinity;
  /** The text the keyboard was in the last. It knows in which lines that is now, and says nothing when the keyboard has gone; what is marked there; and how to end that. */
  public text: { readonly lines: () => Lines | null; readonly marked: () => OnTheScreen | null; readonly unmark: () => void } | null = null;

  private readonly _document = inject(DOCUMENT);

  /** Somebody has pressed something in the panel of the files. The line under them is the place of the terminal when that is covered. */
  public entered({ target }: FocusEvent): void {
    this.wantsTheFile.set(false);
    this.amongFiles.set(!(target instanceof Element) || target.closest(FOR_THE_TERMINAL) === null);
  }

  /** The keyboard is in the text of the file. */
  public isInTheFile(): boolean {
    return (this._document.activeElement?.closest(THE_FILE) ?? null) !== null;
  }

  /** The keyboard goes from the terminal to the list of files, to the file, and back. */
  public goOn(): void {
    const parts = PARTS.map((part) => this._reachable(part)).filter((part) => part !== undefined);
    const here = parts.findIndex((part) => (part.closest('.pile, g-new-terminal') ?? part).contains(this._document.activeElement));
    const next = parts[(here + 1) % parts.length];
    this.amongFiles.set(next?.closest('g-files') instanceof Element && next.closest(FOR_THE_TERMINAL) === null);
    next?.focus();
  }

  public toTheTerminal(): void {
    this.wantsTheFile.set(false);
    this.amongFiles.set(false);
  }

  /** Until the file is there nobody hears the keys: the agent must not get what is meant for it. */
  public toTheFile(): void {
    this.amongFiles.set(true);
    this.wantsTheFile.set(true);
    if (this._document.activeElement instanceof HTMLElement) this._document.activeElement.blur();
  }

  /** The file is there. */
  public arrive(): void {
    const file = this.wantsTheFile() ? this._reachable(THE_FILE) : undefined;
    if (file === undefined) return;
    this.wantsTheFile.set(false);
    // The file is where it has to be already. It is not to move for the keyboard.
    file.focus({ preventScroll: true });
  }

  /** The path in the row of a list the keyboard is at. */
  public row(): string | null {
    return this._document.activeElement?.closest<HTMLElement>('.pile [data-path]')?.dataset.path ?? null;
  }

  private _reachable(part: string): HTMLElement | undefined {
    return [...this._document.querySelectorAll<HTMLElement>(part)].find((one) => one.closest('[inert]') === null);
  }
}
