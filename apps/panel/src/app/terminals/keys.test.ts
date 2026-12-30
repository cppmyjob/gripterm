import { describe, expect, it } from 'vitest';
import { actionOf, belongsToTheBrowser } from './keys';

const press = (code: string, held: readonly string[] = []): KeyboardEvent => new KeyboardEvent('keydown', { code, altKey: held.includes('alt'), ctrlKey: held.includes('ctrl'), shiftKey: held.includes('shift'), metaKey: held.includes('meta') });

describe('keys of the window', () => {
  it.each([
    ['Digit1', { kind: 'go', place: 0 }], ['Digit9', { kind: 'go', place: 8 }], ['Digit0', { kind: 'go', place: 9 }],
    ['KeyJ', { kind: 'next-waiting' }], ['KeyN', { kind: 'new' }], ['KeyE', { kind: 'rename' }], ['KeyX', { kind: 'close' }], ['KeyZ', { kind: 'bring-back' }], ['KeyS', { kind: 'dismiss' }],
    ['KeyF', { kind: 'files' }], ['PageUp', { kind: 'move', way: 'up' }], ['PageDown', { kind: 'move', way: 'down' }],
  ])('Alt and %s', (code, action) => {
    expect(actionOf(press(code, ['alt']))).toStrictEqual(action);
  });

  it('F6 goes to the next part of the window, and only by itself', () => {
    expect([press('F6'), press('F6', ['ctrl']), press('F6', ['alt'])].map(actionOf)).toStrictEqual([{ kind: 'next-part' }, null, null]);
  });

  it('Ctrl and the comma open the settings, by the place of the key. Where it types a letter, that letter is for the agent', () => {
    const typed = (key: string): KeyboardEvent => new KeyboardEvent('keydown', { code: 'Comma', key, ctrlKey: true });
    expect([typed(','), typed('\u0431')].map(actionOf)).toStrictEqual([{ kind: 'settings' }, { kind: 'settings' }]);
    expect([typed('w'), press('Comma'), press('Comma', ['alt']), press('Comma', ['ctrl', 'shift']), press('Comma', ['ctrl', 'alt'])].map(actionOf)).toStrictEqual([null, null, null, null, null]);
  });

  it.each([
    ['without Alt', press('KeyJ')],
    ['with Ctrl too: on some keyboards that types a letter', press('KeyJ', ['alt', 'ctrl'])],
    ['with Shift', press('KeyJ', ['alt', 'shift'])],
    ['with the Windows key', press('KeyJ', ['alt', 'meta'])],
    ['a key the agents use', press('KeyW', ['alt'])],
    ['another key the agents use', press('KeyR', ['alt'])],
    ['the key that opened the files before 0.1.4', press('KeyG', ['alt'])],
    ['a sign typed by its number, like Alt+0151', press('Numpad1', ['alt'])],
  ])('are left alone %s', (_what, event) => {
    expect(actionOf(event)).toBeNull();
  });
});

describe('keys that would close or leave the window', () => {
  it.each(['KeyW', 'KeyN', 'KeyT'])('Ctrl and %s, with Shift or without', (code) => {
    expect([belongsToTheBrowser(press(code, ['ctrl'])), belongsToTheBrowser(press(code, ['ctrl', 'shift']))]).toStrictEqual([true, true]);
  });

  it.each(['KeyC', 'KeyI', 'KeyJ', 'KeyO', 'Delete'])('Ctrl with Shift and %s: it opens something of the browser', (code) => {
    expect(belongsToTheBrowser(press(code, ['ctrl', 'shift']))).toBe(true);
  });

  it('are known by the letter a person means, on every keyboard: a French A is where others have Q, and a Russian one has no Latin letters', () => {
    const RUSSIAN = { onA: '\u0444', onW: '\u0446' };
    const typed = (code: string, key: string): KeyboardEvent => new KeyboardEvent('keydown', { code, key, ctrlKey: true });
    expect([typed('KeyQ', 'a'), typed('KeyA', RUSSIAN.onA), typed('KeyI', 'c')].map(belongsToTheBrowser)).toStrictEqual([false, false, false]);
    expect([typed('KeyZ', 'w'), typed('KeyW', RUSSIAN.onW), typed('Comma', 'w')].map(belongsToTheBrowser)).toStrictEqual([true, true, true]);
  });

  it('the browser keeps what edits, makes larger or fills the screen, and nothing that opens a window', () => {
    const CTRL = ['ctrl'];
    const kept: readonly (readonly [string, readonly string[]])[] = [
      ['KeyA', CTRL], ['KeyC', CTRL], ['KeyV', CTRL], ['KeyX', CTRL], ['KeyZ', CTRL], ['KeyY', CTRL], ['KeyV', ['ctrl', 'shift']], ['Digit0', CTRL], ['Minus', CTRL],
      ['ArrowLeft', ['ctrl', 'shift']], ['Escape', []], ['F4', ['alt']], ['F5', []], ['F11', []], ['KeyW', []], ['KeyW', ['alt']], ['KeyA', ['shift']],
    ];
    const taken: typeof kept = [...['KeyJ', 'KeyH', 'KeyO', 'KeyU', 'KeyP', 'F4'].map((code) => [code, CTRL] as const), ...['F1', 'F3', 'F7', 'F12'].map((code) => [code, []] as const), ['Escape', ['shift']]];
    expect(kept.filter(([code, held]) => belongsToTheBrowser(press(code, held)))).toStrictEqual([]);
    expect(taken.filter(([code, held]) => !belongsToTheBrowser(press(code, held)))).toStrictEqual([]);
  });
});
