import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { actionOf, belongsToTheBrowser } from '../terminals/keys';
import { ALT, find, key, lay, openPage, page, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';
import { howToCopyAPath, isHeld, isMain, keysOf, system } from './this-system';

const pressed = (code: string, ...held: readonly string[]): KeyboardEvent => new KeyboardEvent('keydown', { code, altKey: held.includes('alt'), ctrlKey: held.includes('ctrl'), shiftKey: held.includes('shift'), metaKey: held.includes('cmd') });
afterEach(() => { system.set('windows'); });

describe('the keys of a Mac', () => {
  beforeEach(() => { system.set('mac'); });

  it.each([
    ['Digit1', { kind: 'go', place: 0 }], ['Digit0', { kind: 'go', place: 9 }], ['KeyJ', { kind: 'next-waiting' }], ['KeyN', { kind: 'new' }], ['KeyE', { kind: 'rename' }], ['KeyX', { kind: 'close' }], ['KeyZ', { kind: 'bring-back' }],
    ['KeyA', { kind: 'board' }], ['KeyS', { kind: 'dismiss' }], ['KeyF', { kind: 'files' }], ['KeyK', { kind: 'full-width' }], ['KeyI', { kind: 'give-path' }], ['ArrowUp', { kind: 'move', way: 'up' }], ['ArrowDown', { kind: 'move', way: 'down' }],
  ])('Ctrl and Cmd together with %s do what Alt does on Windows', (code, action) => {
    expect(actionOf(pressed(code, 'ctrl', 'cmd'))).toStrictEqual(action);
  });

  it('are few besides: Shift closes all who have finished, Cmd and the comma open the settings, and F6 goes to the next part', () => {
    expect([pressed('KeyX', 'ctrl', 'cmd', 'shift'), pressed('Comma', 'cmd'), pressed('F6')].map((event) => actionOf(event))).toStrictEqual([{ kind: 'close-finished' }, { kind: 'settings' }, { kind: 'next-part' }]);
  });

  it('are left alone when it is Option, which writes a sign, or Ctrl, which is for the agent', () => {
    const others = [pressed('KeyJ', 'alt'), pressed('KeyN', 'alt', 'ctrl', 'cmd'), pressed('KeyC', 'ctrl'), pressed('Comma', 'ctrl'), pressed('KeyX', 'cmd'), pressed('KeyJ', 'ctrl', 'cmd', 'shift'), pressed('KeyJ', 'cmd', 'shift'), pressed('F6', 'shift'), pressed('KeyJ')];
    expect(others.map((event) => actionOf(event))).toStrictEqual(others.map(() => null));
  });

  it('that would open or close a window do not reach the browser. What edits a text does, and what the Mac does with every window', () => {
    const [kept, taken] = [['KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyA', 'KeyQ', 'KeyH', 'KeyM', 'Minus', 'Digit0'], ['KeyN', 'KeyT', 'KeyW', 'KeyP', 'KeyO', 'KeyL', 'KeyR']];
    expect(kept.filter((code) => belongsToTheBrowser(pressed(code, 'cmd')))).toStrictEqual([]);
    expect(taken.filter((code) => !belongsToTheBrowser(pressed(code, 'cmd')))).toStrictEqual([]);
    expect([pressed('KeyZ', 'cmd', 'shift'), pressed('KeyN', 'cmd', 'shift'), pressed('KeyW', 'ctrl'), pressed('KeyW')].map((event) => belongsToTheBrowser(event))).toStrictEqual([false, true, false, false]);
  });

  it('are written as they stand on its keyboard', () => {
    expect(['Alt+J', 'Alt+Shift+X', 'Alt+1\u20260', 'Alt+\u2190', 'Ctrl+,', 'F6', 'Delete', 'Enter'].map(keysOf)).toStrictEqual(['\u2303\u2318J', '\u2303\u21E7\u2318X', '\u2303\u23181\u20260', '\u2303\u2318\u2190', '\u2318,', 'fn F6', '\u2318\u232B', 'Enter']);
    expect(howToCopyAPath()).toBe('In the Finder \u2325\u2318C copies its path, and here \u2318V pastes it.');
  });

  it('with a click are others too: Cmd opens a path, and Ctrl is the right button', () => {
    expect([isMain({ ctrlKey: false, metaKey: true }), isMain({ ctrlKey: true, metaKey: false }), isHeld('Meta'), isHeld('Control'), isHeld('Alt')]).toStrictEqual([true, false, true, true, false]);
  });
});

describe('the page of a program on a Mac', () => {
  beforeEach(async () => {
    await openPage();
    await lay([terminal(1), terminal(2)], { system: 'mac' });
  });
  afterEach(() => { page.destroy(); });

  it('shows its keys everywhere, and hears them', async () => {
    const shown = (selector: string): readonly string[] => [...root().querySelectorAll(`${selector} kbd`)].map((one) => one.textContent);
    expect([shown('footer').slice(0, 3), shown('g-terminal-list .new'), shown('header').at(-1)]).toStrictEqual([['\u2303\u23181\u20260', '\u2303\u2318J', '\u2303\u2318A'], ['\u2303\u2318N'], '\u2318,']);
    expect(find('g-terminal-head h1 button').title.endsWith('(\u2303\u2318E)')).toBe(true);
    expect(root().textContent).not.toContain('Alt+');
    await key('KeyN', ALT);
    expect(root().querySelector('g-new-terminal')).toBeNull();
    await key('KeyN', { ctrlKey: true, metaKey: true });
    expect(root().querySelector('g-new-terminal')).not.toBeNull();
  });
});
