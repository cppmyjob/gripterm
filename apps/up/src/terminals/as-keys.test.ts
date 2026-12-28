import { describe, expect, it } from 'vitest';
import { asKeys } from './as-keys';

/** A key that is pressed and let go, and carries this sign. */
const key = (code: number): string => `\u001B[0;0;${code};1;0;1_\u001B[0;0;${code};0;0;1_`;

describe('what a person types on its way into the console of Windows', () => {
  it.each([
    ['the numero sign', '\u2116', 0x2116], ['a dash', '\u2014', 0x2014], ['the euro', '\u20AC', 0x20AC], ['a quotation mark', '\u00AB', 0xAB], ['dots', '\u2026', 0x2026],
  ])('%s goes as a key: the console would make Alt and a number of it, and some agents throw that away', (_what, sign, code) => {
    expect(asKeys(`a${sign}b`)).toBe(`a${key(code)}b`);
  });

  it.each([
    ['plain text and what a key sends', 'ls -la\r\u001B[A\u0003\u007F'],
    ['a letter of any language', '\u043F\u0440\u0438\u0432\u0435\u0442 \u4F60\u597D \u00E9'],
    ['a sign that takes two places in the text', '\u{1F642}'],
  ])('%s goes as it is', (_what, text) => {
    expect(asKeys(text)).toBe(text);
  });
});
