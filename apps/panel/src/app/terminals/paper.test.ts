import { READY, lookOf } from '@gripterm/core';
import type { Size } from '@gripterm/protocol';
import { FitAddon } from '@xterm/addon-fit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { system } from '../look/this-system';
import { addBrowserParts, resizeWindow } from '../testing/browser-parts';
import { keyDown } from '../testing/keys';
import { Paper, newTerminal } from './paper';
import type { Follower } from './pointing';

const SIZE = { cols: 40, rows: 5 };
/** Where words lead has tests of its own. */
const NOWHERE: Follower = { find: async () => await Promise.resolve([]), over: () => undefined, pressed: () => undefined };

let place = document.createElement('div');
let typed: string[] = [];
let rooms: Size[] = [];
/** Whose terminal it is. */
let front: object | null = null;
let terminal = newTerminal();
let paper: Paper;
beforeEach(() => {
  addBrowserParts();
  place = document.createElement('div');
  document.body.append(place);
  typed = [];
  rooms = [];
  terminal = newTerminal();
  front = { number: 1 };
  paper = new Paper(place, { typed: (text) => { typed.push(text); }, room: (size) => { rooms.push(size); }, whose: () => front, ...NOWHERE }, terminal);
});
afterEach(() => {
  paper.dispose();
  place.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  system.set('windows');
});

const drawn = async (text: string): Promise<number> => await new Promise((resolve) => { paper.draw({ kind: 'more', text }, resolve); });
const line = (number: number): string => terminal.buffer.active.getLine(number)?.translateToString(true) ?? '';
const sizeNow = (): Size => ({ cols: terminal.cols, rows: terminal.rows });
const whole = (text: string, size: Size = SIZE): void => { paper.draw({ kind: 'whole', text, size, links: [] }, () => undefined); };
function key(code: string, held: KeyboardEventInit = {}): KeyboardEvent {
  const event = keyDown(code, held);
  place.querySelector('textarea')?.dispatchEvent(event);
  return event;
}
const CTRL = { ctrlKey: true };

it('text that comes without keys is typed, also when the key that has led here was let go in another field', () => {
  const says = (data: string): void => { place.querySelector('textarea')?.dispatchEvent(new InputEvent('input', { data, inputType: 'insertText', bubbles: true, cancelable: true, composed: true })); };
  paper.focus();
  says('one');
  key('AltLeft', { key: 'Alt', altKey: true });
  const form = place.appendChild(document.createElement('input'));
  form.focus();
  paper.focus();
  says('two');
  expect(typed).toStrictEqual(['one', 'two']);
});

describe('drawing', () => {
  it('goes on with the stream and tells how much of it has been drawn', async () => {
    whole('one ');
    expect(await drawn('two')).toBe(3);
    expect(line(0)).toBe('one two');
  });

  it('a new picture has a cursor again when the one before had none', async () => {
    paper.focus();
    whole('one\u001B[?25l');
    whole('two');
    await drawn('');
    await vi.waitFor(() => { expect([line(0), place.querySelector('.xterm-cursor') === null]).toStrictEqual(['two', false]); });
  });

  it('a new picture takes the place of all that was there', async () => {
    whole('something long\r\nand a second line\u001B[?1000h');
    whole('new', { cols: 20, rows: 3 });
    await drawn('');
    expect([line(0), line(1), sizeNow()]).toStrictEqual(['new', '', { cols: 20, rows: 3 }]);
  });

  it('keeps the place somebody has scrolled to, when it is asked to', async () => {
    const LINES = Array.from({ length: 30 }, (_, number) => `line ${number}`).join('\r\n');
    whole(LINES);
    await drawn('');
    expect(paper.scrolledUp).toBe(0);
    terminal.scrollLines(-7);
    expect(paper.scrolledUp).toBe(7);
    paper.draw({ kind: 'whole', text: LINES, size: SIZE, links: [] }, () => undefined, 7);
    await drawn('');
    expect(paper.scrolledUp).toBe(7);
    whole(LINES);
    await drawn('');
    expect(paper.scrolledUp).toBe(0);
  });

  it('takes another size only where the stream says so', async () => {
    whole('');
    paper.draw({ kind: 'more', text: 'x'.repeat(30) }, () => undefined);
    paper.draw({ kind: 'size', size: { cols: 60, rows: 5 } }, () => undefined);
    await drawn('y'.repeat(20));
    expect([sizeNow(), line(0).length]).toStrictEqual([{ cols: 60, rows: 5 }, 50]);
  });
});

it('what was still to be drawn when it is thrown away is forgotten', async () => {
  let told = 0;
  whole('hello');
  paper.draw({ kind: 'more', text: 'more' }, () => { told += 1; });
  paper.dispose();
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  expect(told).toBe(0);
});

describe('what a person does', () => {
  it('keys go to the agent', () => {
    key('KeyA');
    key('KeyW', CTRL);
    expect(typed).toStrictEqual(['a', '\u0017']);
  });

  it('Shift+Enter begins a new line and sends nothing yet', () => {
    expect(key('Enter', { shiftKey: true }).defaultPrevented).toBe(true);
    key('Enter');
    expect(typed).toStrictEqual(['\u001B\r', '\r']);
  });

  it('Ctrl+V is left to the browser: it knows what was copied', () => {
    expect([key('KeyV', CTRL).defaultPrevented, key('KeyV', { ...CTRL, shiftKey: true }).defaultPrevented, typed]).toStrictEqual([false, false, []]);
  });

  it('Ctrl+Shift+C copies too, as in other terminals', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (text: string) => { written.push(text); await Promise.resolve(); } } });
    whole('hello');
    await drawn('');
    key('KeyC', { ...CTRL, shiftKey: true });
    terminal.selectAll();
    key('KeyC', { ...CTRL, shiftKey: true });
    expect([written.map((text) => text.trim()), terminal.hasSelection(), typed]).toStrictEqual([['hello'], false, []]);
    vi.unstubAllGlobals();
  });

  it.each([['F5', 116], ['F11', 122]])('%s is left to the browser: it loads the page again or fills the screen', (code, keyCode) => {
    const event = Object.defineProperty(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true }), 'keyCode', { value: keyCode });
    place.querySelector('textarea')?.dispatchEvent(event);
    expect([event.defaultPrevented, typed]).toStrictEqual([false, []]);
  });

  it('Ctrl+C copies what is marked, and the next one goes to the agent', async () => {
    whole('hello');
    await drawn('');
    terminal.selectAll();
    expect(key('KeyC', CTRL).defaultPrevented).toBe(false);
    expect(typed).toStrictEqual([]);
    place.querySelector('.xterm')?.dispatchEvent(new Event('copy', { bubbles: true }));
    key('KeyC', CTRL);
    expect(typed).toStrictEqual(['\u0003']);
  });
});

it('on a Mac copying and pasting have the key Cmd. With Ctrl every letter is for the agent, whatever is marked', async () => {
  system.set('mac');
  whole('hello');
  await drawn('');
  terminal.selectAll();
  expect([key('KeyC', { metaKey: true }).defaultPrevented, key('KeyV', { metaKey: true }).defaultPrevented, typed]).toStrictEqual([false, false, []]);
  key('KeyC', { ctrlKey: true });
  key('KeyV', { ctrlKey: true });
  key('KeyC', { ctrlKey: true, shiftKey: true });
  expect(typed.slice(0, 2)).toStrictEqual(['\u0003', '\u0016']);
});

describe('the right button', () => {
  let copied = '';
  beforeEach(() => {
    copied = 'from elsewhere';
    vi.stubGlobal('navigator', { clipboard: { writeText: async (text: string) => { copied = text.trim(); await Promise.resolve(); }, readText: async () => await Promise.resolve(copied) } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  async function pressRight(held: MouseEventInit = {}): Promise<void> {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, ...held });
    place.querySelector('.xterm-screen')?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await Promise.resolve();
  }

  it('pastes, and copies when something is marked', async () => {
    await pressRight();
    expect(typed).toStrictEqual(['from elsewhere']);
    whole('hello');
    await drawn('');
    terminal.selectAll();
    await pressRight();
    expect([copied, terminal.hasSelection(), typed.length]).toStrictEqual(['hello', false, 1]);
  });

  it('is also the left one with Ctrl on a Mac, where many a mouse has no other', async () => {
    await pressRight({ button: 0, ctrlKey: true });
    expect(typed).toStrictEqual([]);
    system.set('mac');
    await pressRight({ button: 0, ctrlKey: true });
    expect(typed).toStrictEqual(['from elsewhere']);
  });

  it('is left to a program that listens to the mouse: it pastes by itself. With Shift it is ours again', async () => {
    await drawn('\u001B[?1000h');
    await pressRight();
    expect(typed).toStrictEqual([]);
    await pressRight({ shiftKey: true });
    expect(typed).toStrictEqual(['from elsewhere']);
  });

  it('is ours with Option on a Mac, as the marking of a text is there', async () => {
    system.set('mac');
    await drawn('\u001B[?1000h');
    await pressRight({ shiftKey: true });
    expect(typed).toStrictEqual([]);
    await pressRight({ altKey: true });
    expect([typed, terminal.options.macOptionClickForcesSelection]).toStrictEqual([['from elsewhere'], true]);
  });

  it('gives nothing to somebody else who has come to the front while the browser was reading, or asking whether it may', async () => {
    const pressed = pressRight();
    front = { number: 2 };
    await pressed;
    expect(typed).toStrictEqual([]);
  });

  it('is not the key beside the right Ctrl: that one opens a menu in the browser, and here it does nothing', async () => {
    await pressRight({ button: 0 });
    expect(typed).toStrictEqual([]);
  });

  it('does nothing when the browser does not let us read what was copied', async () => {
    vi.stubGlobal('navigator', { clipboard: { readText: async () => { await Promise.resolve(); throw new Error('no'); } } });
    await pressRight();
    expect(typed).toStrictEqual([]);
  });
});

it('never answers what a program asks its terminal: the program has a screen of its own for that', async () => {
  const QUESTIONS = ['\u001B[c', '\u001B[>c', '\u001B[5n', '\u001B[6n', '\u001B[?6n', '\u001B[4$p', '\u001B[?25$p', '\u001BP$qm\u001B\\', '\u001B]4;1;?\u0007', '\u001B]10;?\u0007', '\u001B]11;?\u0007', '\u001B]12;?\u0007'];
  await drawn(`${QUESTIONS.join('')}still here`);
  expect([typed, line(0)]).toStrictEqual([[], 'still here']);
});

it('a link does nothing: where it leads is written by somebody else', () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  terminal.options.linkHandler?.activate(new MouseEvent('click'), 'https://example.com', { start: { x: 1, y: 1 }, end: { x: 2, y: 1 } });
  expect(open).not.toHaveBeenCalled();
});

it('knows whether a program wants to hear who looks at it', async () => {
  await drawn('');
  expect(paper.tellsWhoLooks).toBe(false);
  await drawn('\u001B[?1004h');
  expect(paper.tellsWhoLooks).toBe(true);
});

describe('room', () => {
  it('is told when the window has stopped changing, the first time too', () => {
    vi.useFakeTimers();
    const measured = vi.spyOn(FitAddon.prototype, 'proposeDimensions').mockReturnValue({ cols: 100, rows: 30 });
    paper.dispose();
    paper = new Paper(place, { typed: () => undefined, room: (room) => { rooms.push(room); }, whose: () => null, ...NOWHERE });
    paper.writeIn(14);
    vi.advanceTimersByTime(150);
    measured.mockReturnValue({ cols: 80, rows: 10 });
    resizeWindow();
    vi.advanceTimersByTime(150);
    expect(rooms).toStrictEqual([]);
    vi.advanceTimersByTime(50);
    expect(rooms).toStrictEqual([{ cols: 80, rows: 10 }]);
    resizeWindow();
    vi.advanceTimersByTime(200);
    expect(rooms).toHaveLength(1);
    paper.tellRoom();
    expect(rooms).toHaveLength(2);
  });

  it('is told anew when the text has another size, once for a row of steps, and not before the first size is known', () => {
    vi.useFakeTimers();
    const measured = vi.spyOn(FitAddon.prototype, 'proposeDimensions').mockReturnValue({ cols: 100, rows: 30 });
    resizeWindow();
    vi.advanceTimersByTime(200);
    expect(rooms).toStrictEqual([]);
    paper.writeIn(14);
    vi.advanceTimersByTime(200);
    expect(rooms).toStrictEqual([{ cols: 100, rows: 30 }]);
    measured.mockReturnValue({ cols: 90, rows: 26 });
    for (const pixels of [15, 16]) {
      paper.writeIn(pixels);
      vi.advanceTimersByTime(150);
    }
    expect([rooms.length, terminal.options.fontSize]).toStrictEqual([1, 16]);
    vi.advanceTimersByTime(50);
    expect(rooms.slice(1)).toStrictEqual([{ cols: 90, rows: 26 }]);
  });

  it('nothing is told while there is nothing to measure', () => {
    vi.useFakeTimers();
    paper.writeIn(14);
    vi.advanceTimersByTime(200);
    expect(rooms).toStrictEqual([]);
  });
});

it('looks for a sign that its own font draws too small in another one first', () => {
  expect(terminal.options.fontFamily).toBe('"Signs", "Cascadia Mono", Consolas, Menlo, monospace');
});

it('has the colours of the window and its font, and tells the room anew when the letters of another font are wider', () => {
  vi.useFakeTimers();
  const room = vi.spyOn(FitAddon.prototype, 'proposeDimensions').mockReturnValue({ cols: 90, rows: 30 });
  paper.writeIn(14);
  vi.advanceTimersByTime(200);
  room.mockReturnValue({ cols: 80, rows: 30 });
  paper.dress(lookOf(READY.day), '"Hack"');
  vi.advanceTimersByTime(200);
  const { background, red, magenta, brightMagenta, cursorAccent, selectionBackground } = terminal.options.theme ?? {};
  const { terminal: day } = lookOf(READY.day);
  expect([background, red, magenta, brightMagenta, cursorAccent, selectionBackground]).toStrictEqual([day.background, day.red, day.purple, day.brightPurple, day.background, day.selection]);
  expect([terminal.options.fontFamily, rooms]).toStrictEqual(['"Hack"', [{ cols: 90, rows: 30 }, { cols: 80, rows: 30 }]]);
});
