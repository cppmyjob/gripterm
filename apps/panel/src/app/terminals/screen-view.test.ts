import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { USUAL_SETTINGS } from '@gripterm/core';
import { FitAddon } from '@xterm/addon-fit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { Sizes } from '../settings/sizes';
import { addBrowserParts } from '../testing/browser-parts';
import { keyDown } from '../testing/keys';
import { PATIENTLY } from '../testing/patience';
import { PretendConnection, deskWith, terminal } from '../testing/pretend-connection';
import { Leads } from './leads';
import { ScreenView } from './screen-view';
import { Sight } from './sight';

const FIRST = { machine: 'home', number: 1 };
const SECOND = { machine: 'home', number: 2 };
const SIZE = { cols: 40, rows: 5 };
const ROOM = { kind: 'room', size: { cols: 100, rows: 30 } };

/** Where words lead has tests of its own. */
const leads = { find: vi.fn(async (words: readonly string[]) => await Promise.resolve(words.map(() => []))), point: vi.fn(async () => { await Promise.resolve(); }), follow: vi.fn(async () => { await Promise.resolve(); }), typed: vi.fn() };
const sight = { isAtTheEnd: (): boolean => false };
let program = new PretendConnection();
let view: ComponentFixture<ScreenView>;
let desk: Desk;
beforeEach(async () => {
  addBrowserParts();
  vi.spyOn(FitAddon.prototype, 'proposeDimensions').mockReturnValue({ cols: 100, rows: 30 });
  program = new PretendConnection();
  TestBed.configureTestingModule({ providers: [Desk, Sizes, { provide: Leads, useValue: leads }, { provide: Sight, useValue: sight }, { provide: CONNECTION, useValue: program }] });
  desk = TestBed.inject(Desk);
  view = TestBed.createComponent(ScreenView);
  view.componentRef.setInput('listens', true);
  await show(null);
  program.say({ kind: 'settings', settings: USUAL_SETTINGS });
  await vi.waitUntil(() => program.sent.length === 1, PATIENTLY);
});
afterEach(() => {
  view.destroy();
  vi.restoreAllMocks();
});

async function show(address: typeof FIRST | null): Promise<void> {
  program.say(deskWith(address === null ? [] : [terminal(1), terminal(2)], { windowsBuild: 26_100 }));
  if (address !== null) desk.choose(address);
  await view.whenStable();
}
const text = (): string => (view.nativeElement as HTMLElement).querySelector('.xterm-rows')?.textContent.trim() ?? '';

describe('one terminal of a program', () => {
  it('there is room before there is a terminal: the program has to know it to start one', () => {
    expect(program.sent).toStrictEqual([ROOM]);
  });

  it('who comes back to a terminal finds it where it was scrolled to', async () => {
    const LINES = Array.from({ length: 30 }, (_, number) => `line ${number}`).join('\r\n');
    const picture = { kind: 'whole', text: LINES, size: SIZE, links: [] } as const;
    await show(FIRST);
    program.say({ kind: 'screen', terminal: FIRST, part: picture });
    await expect.poll(text, PATIENTLY).toContain('line 29');
    (view.nativeElement as HTMLElement).querySelector('textarea')?.dispatchEvent(keyDown('PageUp', { shiftKey: true }));
    await expect.poll(text, PATIENTLY).not.toContain('line 29');
    const before = text();
    await show(SECOND);
    program.say({ kind: 'screen', terminal: SECOND, part: picture });
    await expect.poll(text, PATIENTLY).toContain('line 29');
    await show(FIRST);
    program.say({ kind: 'screen', terminal: FIRST, part: picture });
    await expect.poll(text, PATIENTLY).toBe(before);
    program.say({ kind: 'screen', terminal: FIRST, part: picture });
    await expect.poll(text, PATIENTLY).toBe(before);
  });

  it('its end is on the screen when its own picture is there and nobody has scrolled up', async () => {
    const LINES = Array.from({ length: 30 }, (_, number) => `line ${number}`).join('\r\n');
    await show(FIRST);
    expect(sight.isAtTheEnd()).toBe(false);
    program.say({ kind: 'screen', terminal: FIRST, part: { kind: 'whole', text: LINES, size: SIZE, links: [] } });
    await expect.poll(text, PATIENTLY).toContain('line 29');
    expect(sight.isAtTheEnd()).toBe(true);
    (view.nativeElement as HTMLElement).querySelector('textarea')?.dispatchEvent(keyDown('PageUp', { shiftKey: true }));
    await expect.poll(text, PATIENTLY).not.toContain('line 29');
    expect(sight.isAtTheEnd()).toBe(false);
  });

  it('what is pressed with Ctrl leads somewhere', async () => {
    await show(FIRST);
    program.say({ kind: 'screen', terminal: FIRST, part: { kind: 'whole', text: 'src/a.ts', size: SIZE, links: [] } });
    await expect.poll(text, PATIENTLY).toContain('src/a.ts');
    const screen = (view.nativeElement as HTMLElement).querySelector('.xterm-screen');
    if (screen !== null) vi.spyOn(screen, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 50));
    screen?.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true, clientX: 15, clientY: 5 }));
    await expect.poll(() => leads.follow.mock.calls, PATIENTLY).toMatchObject([[{ words: 'src/a.ts', line: null, files: [], addresses: [] }, { x: 15, y: 5 }]]);
    expect(leads.find).toHaveBeenCalledWith(['src/a.ts']);
  });

  it('the program is asked for the one in front and for no other', async () => {
    await show(FIRST);
    await show(SECOND);
    await show(null);
    expect(program.sent.slice(1)).toStrictEqual([
      { kind: 'watch', terminal: FIRST }, { kind: 'unwatch', terminal: FIRST }, { kind: 'watch', terminal: SECOND }, { kind: 'unwatch', terminal: SECOND },
    ]);
  });

  it('and is asked again when it comes back', async () => {
    await show(FIRST);
    program.open.set(false);
    await view.whenStable();
    program.forget();
    program.open.set(true);
    await view.whenStable();
    expect(program.sent).toStrictEqual([ROOM, { kind: 'watch', terminal: FIRST }]);
  });

  it('shows what it hears of it, and says how much it has drawn', async () => {
    await show(FIRST);
    program.say({ kind: 'screen', terminal: FIRST, part: { kind: 'whole', text: 'hello ', size: SIZE, links: [] } });
    program.say({ kind: 'screen', terminal: SECOND, part: { kind: 'more', text: 'a stranger' } });
    program.say({ kind: 'screen', terminal: FIRST, part: { kind: 'more', text: 'world' } });
    await expect.poll(text, PATIENTLY).toBe('hello world');
    expect(program.sent.at(-1)).toStrictEqual({ kind: 'seen', terminal: FIRST, chars: 5 });
  });

  it('what is typed goes to the one that was chosen, also when it was in front already, and to nobody when there is none', async () => {
    const field = (view.nativeElement as HTMLElement).querySelector('textarea');
    field?.dispatchEvent(keyDown('KeyA'));
    expect(program.deeds).toStrictEqual([]);
    await show(FIRST);
    field?.blur();
    await show(FIRST);
    document.activeElement?.dispatchEvent(keyDown('KeyB'));
    expect([program.deeds, leads.typed.mock.lastCall]).toStrictEqual([[{ kind: 'type', terminal: FIRST, text: 'b' }], ['b']]);
  });

  it('what is pasted goes to the one that was in front when the button was pressed, or to nobody', async () => {
    let read = (): void => undefined;
    vi.stubGlobal('navigator', { clipboard: { readText: async () => await new Promise((resolve) => { read = () => { resolve('copied'); }; }) } });
    const pressRight = (): void => { (view.nativeElement as HTMLElement).querySelector('.xterm-screen')?.dispatchEvent(new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true })); };
    await show(FIRST);
    pressRight();
    read();
    await vi.waitFor(() => { expect(program.deeds).toStrictEqual([{ kind: 'type', terminal: FIRST, text: 'copied' }]); }, PATIENTLY);
    pressRight();
    await show(SECOND);
    read();
    await view.whenStable();
    expect(program.deeds).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('the one that goes away hears that nobody looks at it, when it wants to know', async () => {
    await show(FIRST);
    program.say({ kind: 'screen', terminal: FIRST, part: { kind: 'whole', text: 'hello\u001B[?1004h', size: SIZE, links: [] } });
    await expect.poll(text, PATIENTLY).toBe('hello');
    program.forget();
    await show(SECOND);
    expect(program.deeds).toStrictEqual([{ kind: 'type', terminal: FIRST, text: '\u001B[O' }]);
  });
});
