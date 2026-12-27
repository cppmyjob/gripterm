import { describe, expect, it } from 'vitest';
import { actionOf, belongsToTheBrowser } from './keys';

const press = (code: string, held: readonly string[] = []): KeyboardEvent => new KeyboardEvent('keydown', { code, altKey: held.includes('alt'), ctrlKey: held.includes('ctrl'), shiftKey: held.includes('shift'), metaKey: held.includes('meta') });

describe('keys of the window', () => {
  it.each([
    ['Digit1', { kind: 'go', place: 0 }], ['Digit9', { kind: 'go', place: 8 }], ['Digit0', { kind: 'go', place: 9 }],
    ['KeyJ', { kind: 'next-waiting' }], ['KeyN', { kind: 'new' }], ['KeyE', { kind: 'rename' }], ['KeyX', { kind: 'close' }],
  ])('Alt and %s', (code, action) => {
    expect(actionOf(press(code, ['alt']))).toStrictEqual(action);
  });

  it.each([
    ['without Alt', press('KeyJ')],
    ['with Ctrl too: on some keyboards that types a letter', press('KeyJ', ['alt', 'ctrl'])],
    ['with Shift', press('KeyJ', ['alt', 'shift'])],
    ['with the Windows key', press('KeyJ', ['alt', 'meta'])],
    ['a key the agents use', press('KeyW', ['alt'])],
    ['another key the agents use', press('KeyR', ['alt'])],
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

  it.each([['KeyR', ['ctrl']], ['KeyC', ['ctrl']], ['KeyW', []], ['KeyW', ['alt']], ['KeyV', ['ctrl', 'shift']], ['KeyA', ['shift']]])('and not %s with %j', (code, held) => {
    expect(belongsToTheBrowser(press(code, held))).toBe(false);
  });
});
