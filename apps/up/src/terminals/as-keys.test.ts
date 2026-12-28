import { describe, expect, it } from 'vitest';
import { Keys } from './as-keys';

/** A key that is pressed and let go, and carries this sign. */
const key = (code: number): string => `\u001B[0;0;${code};1;0;1_\u001B[0;0;${code};0;0;1_`;

describe('what a person types on its way into the console of Windows', () => {
  it.each([
    ['the numero sign', '\u2116', 0x2116], ['a dash', '\u2014', 0x2014], ['the euro', '\u20AC', 0x20AC], ['a quotation mark', '\u00AB', 0xAB], ['dots', '\u2026', 0x2026],
  ])('%s goes as a key: the console would make Alt and a number of it, and some agents throw that away', (_what, sign, code) => {
    expect(new Keys().from(`a${sign}b`)).toBe(`a${key(code)}b`);
  });

  it.each([
    ['plain text and what a key sends', 'ls -la\r\u001B[A\u0003\u007F'],
    ['Escape', '\u001B'],
    ['a letter of any language', '\u043F\u0440\u0438\u0432\u0435\u0442 \u4F60\u597D \u00E9'],
    ['a sign that takes two places in the text', '\u{1F642}'],
  ])('%s goes as it is', (_what, text) => {
    expect(new Keys().from(text)).toBe(text);
  });

  it('after such a sign Escape goes as a key too: the console would wait for what comes after it, and nobody could stop an agent', () => {
    const keys = new Keys();
    keys.from('\u2116');
    expect([keys.from('\u001B'), keys.from('a'), keys.from('\u001B[A'), keys.from('\u001Bd')]).toStrictEqual(['\u001B[27;1;27;1;0;1_\u001B[27;1;27;0;0;1_', 'a', '\u001B[A', '\u001Bd']);
  });
});
