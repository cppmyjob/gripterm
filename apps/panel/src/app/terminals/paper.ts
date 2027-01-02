import { GRIPTERM, type Look, lookOf } from '@gripterm/core';
import { SCROLLBACK, type ScreenPart, type Size } from '@gripterm/protocol';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { type IFunctionIdentifier, Terminal } from '@xterm/xterm';
import { lettersWith } from '../look/letters';
import { inATerminal } from '../look/theme';
import { isForTheWindow, isMain, onAMac } from '../look/this-system';
import { letterOf } from './keys';
import { type Follower, Pointing } from './pointing';

/** Clears everything: the text, the colours and the modes a program has switched on. The first of these leaves a hidden cursor hidden, and the second one shows it. */
const FROM_THE_BEGINNING = '\u001Bc\u001B[!p';
/** What agents take for a new line inside a message. The library sends the same for Enter with Shift and without. */
const NEW_LINE = '\u001B\r';
/** The page is still being laid out when it opens, and somebody who pulls at its edge or turns up the text passes many sizes. A program draws itself anew for each. */
const SETTLED_MS = 200;
/** They load the page again and fill the screen. No agent asks for them. */
const KEYS_OF_THE_WINDOW = /^F(?:5|11)$/u;
/** The number of a button of the mouse. */
const RIGHT = 2;
/** On a Mac many have a mouse with one button, and press Ctrl for the other. */
const isRight = ({ button, ctrlKey }: MouseEvent): boolean => button === RIGHT || (onAMac() && ctrlKey);

/** What a program can ask its terminal: who it is, how it is, where the cursor is, which modes are on. */
const QUESTIONS: readonly IFunctionIdentifier[] = [
  { final: 'c' }, { prefix: '>', final: 'c' },
  { final: 'n' }, { prefix: '?', final: 'n' },
  { intermediates: '$', final: 'p' }, { prefix: '?', intermediates: '$', final: 'p' },
];
const QUESTION_ABOUT_A_SETTING: IFunctionIdentifier = { intermediates: '$', final: 'q' };
/** And its colours. They can be set in the same way. */
const ONE_OF_THE_PALETTE = 4;
const INK = 10;
const PAPER = 11;
const CURSOR = 12;
const COLOURS = [ONE_OF_THE_PALETTE, INK, PAPER, CURSOR];

interface Listeners extends Follower {
  readonly typed: (text: string) => void;
  /** There is so much room for a terminal here. */
  readonly room: (size: Size) => void;
  /** Whose terminal is in front. The same thing as long as it is the same one. */
  readonly whose: () => object | null;
}

export const newTerminal = (look = lookOf(GRIPTERM), letters = lettersWith()): Terminal => new Terminal({
  allowProposedApi: true,
  scrollback: SCROLLBACK,
  fontFamily: letters,
  theme: inATerminal(look),
  minimumContrastRatio: 4.5,
  macOptionClickForcesSelection: true,
});

/**
 * Where a terminal is drawn: the library, told how to behave in this window.
 *
 * It draws what it is given and never thinks for itself. The size comes from the
 * program with the stream, and questions of a program are answered by the screen
 * the program keeps, or it would hear every answer twice.
 */
export class Paper {
  private readonly _terminal: Terminal;
  private readonly _fit = new FitAddon();
  private readonly _listeners: Listeners;
  private readonly _watcher: ResizeObserver;
  private readonly _pointing: Pointing;
  private _settled: ReturnType<typeof setTimeout> | undefined;
  private _knowsItsText = false;
  private _told: Size | null = null;
  private _over = false;

  constructor(place: HTMLElement, listeners: Listeners, terminal = newTerminal()) {
    this._terminal = terminal;
    this._listeners = listeners;
    terminal.loadAddon(this._fit);
    // As in the program. Otherwise some signs are one cell wide here and two there.
    terminal.loadAddon(new Unicode11Addon());
    terminal.unicode.activeVersion = '11';
    this._keepSilent();
    this._pointing = new Pointing(terminal, place, listeners);
    terminal.onData(listeners.typed);
    terminal.attachCustomKeyEventHandler((event) => !this._isForTheBrowser(event) && !this._beginsALine(event) && !this._copies(event));
    terminal.open(place);
    // The key that has led here may have been let go in another field. Until the library hears of that it drops all text that comes without keys: what somebody dictates, or picks from a panel.
    terminal.textarea?.addEventListener('focus', ({ target }) => { target?.dispatchEvent(new KeyboardEvent('keyup')); });
    // It has been copied, so the next Ctrl+C is for the agent again.
    place.addEventListener('copy', () => { terminal.clearSelection(); });
    place.addEventListener('contextmenu', (event) => { this._rightPressed(event); }, { capture: true });
    this._watcher = new ResizeObserver(() => { this._settle(); });
    this._watcher.observe(place);
  }

  /** So many lines above the end is what the person looks at. */
  public get scrolledUp(): number {
    const { baseY, viewportY } = this._terminal.buffer.active;
    return baseY - viewportY;
  }

  /** The program that is drawn here wants to hear whether somebody looks at it. */
  public get tellsWhoLooks(): boolean {
    return this._terminal.modes.sendFocusMode;
  }

  /** Windows draws a terminal in its own way, and each version of it a little differently. */
  public drawAsWindows(buildNumber: number): void {
    this._terminal.options.windowsPty = { backend: 'conpty', buildNumber };
  }

  /** So large is the text from now on. Before it is known there is no telling how much room there is for a terminal. */
  public writeIn(pixels: number): void {
    this._terminal.options.fontSize = pixels;
    this._knowsItsText = true;
    this._settle();
  }

  /** So it looks from now on. The letters of another font may be wider, and then there is another room. */
  public dress(look: Look, letters: string): void {
    this._terminal.options.theme = inATerminal(look);
    this._terminal.options.fontFamily = letters;
    this._settle();
  }

  /** Tells, when it is drawn, how many characters of the stream that were. A whole picture can be shown so many lines above its end. */
  public draw(part: ScreenPart, drawn: (chars: number) => void, scrolledUp = 0): void {
    if (part.kind === 'more') this._write(part.text, () => { drawn(part.text.length); });
    else this._resize(part.kind === 'whole' ? FROM_THE_BEGINNING : '', part.size);
    if (part.kind !== 'whole') return;
    this._pointing.begin(part.links);
    this._write(part.text, () => { this._terminal.scrollLines(-scrolledUp); });
  }

  public focus(): void {
    this._terminal.focus();
  }

  /** Tells the room again, to somebody who has not heard it. */
  public tellRoom(): void {
    if (this._told !== null) this._listeners.room(this._told);
  }

  public dispose(): void {
    this._over = true;
    clearTimeout(this._settled);
    this._watcher.disconnect();
    this._terminal.dispose();
  }

  /** After everything that was written before: that was meant for the old size. */
  private _resize(before: string, { cols, rows }: Size): void {
    this._write(before, () => { this._terminal.resize(cols, rows); });
  }

  /** The library goes on with what it was given even after it was thrown away, and complains about it. */
  private _write(text: string, then: () => void): void {
    this._terminal.write(text, () => { if (!this._over) then(); });
  }

  private _settle(): void {
    clearTimeout(this._settled);
    this._settled = setTimeout(() => { this._measure(); }, SETTLED_MS);
  }

  private _measure(): void {
    if (!this._knowsItsText) return;
    const room = this._fit.proposeDimensions();
    // A place that is not laid out has no size, and the library says so with something that is not a number.
    if (room === undefined || !Number.isFinite(room.cols + room.rows)) return;
    if (room.cols === this._told?.cols && room.rows === this._told.rows) return;
    this._told = room;
    this._listeners.room(room);
  }

  private _keepSilent(): void {
    const { parser } = this._terminal;
    const heard = (): boolean => true;
    for (const question of QUESTIONS) parser.registerCsiHandler(question, heard);
    parser.registerDcsHandler(QUESTION_ABOUT_A_SETTING, heard);
    for (const colour of COLOURS) parser.registerOscHandler(colour, (data) => data.includes('?'));
  }

  private _beginsALine(event: KeyboardEvent): boolean {
    if (event.type !== 'keydown' || event.key !== 'Enter' || !event.shiftKey || event.ctrlKey || event.altKey) return false;
    event.preventDefault();
    this._listeners.typed(NEW_LINE);
    return true;
  }

  /** The usual way in other terminals. The browser has no copying behind this key, so it is done here. */
  private _copies(event: KeyboardEvent): boolean {
    const { type, ctrlKey, shiftKey, altKey } = event;
    if (onAMac() || type !== 'keydown' || letterOf(event) !== 'c' || !ctrlKey || !shiftKey || altKey || !this._terminal.hasSelection()) return false;
    this._copy();
    return true;
  }

  private _copy(): void {
    void navigator.clipboard.writeText(this._terminal.getSelection());
    this._terminal.clearSelection();
  }

  /** As in the terminal of an editor on Windows: it copies what is marked, and pastes when nothing is. A program that listens to the mouse pastes by itself. */
  private _rightPressed(event: MouseEvent): void {
    event.preventDefault();
    // The library would get its field ready for a menu that never comes.
    event.stopPropagation();
    // A key of the keyboard asks for a menu too, and that is no wish to paste.
    if (!isRight(event) || (this._terminal.modes.mouseTrackingMode !== 'none' && !isForTheWindow(event))) return;
    if (this._terminal.hasSelection()) this._copy();
    else this._paste();
  }

  /** Reading takes a moment, and longer when the browser asks first. Somebody else may be in front by then. */
  private _paste(): void {
    const whose = this._listeners.whose();
    void navigator.clipboard.readText().then((text) => { if (this._listeners.whose() === whose) this._terminal.paste(text); }, () => undefined);
  }

  /** It knows what was copied, and how to copy. */
  private _isForTheBrowser(event: KeyboardEvent): boolean {
    if (KEYS_OF_THE_WINDOW.test(event.code)) return true;
    const letter = letterOf(event);
    // On a Mac these have a key of their own, and with Ctrl every letter is for the agent.
    return isMain(event) && !event.altKey && (letter === 'v' || (letter === 'c' && !event.shiftKey && this._terminal.hasSelection()));
  }
}
