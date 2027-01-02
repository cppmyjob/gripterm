import { describe, expect, it } from 'vitest';
import { Keys } from './as-keys';

/** A key that is pressed and let go, and carries this sign. */
const key = (code: number): string => `\u001B[0;0;${code};1;0;1_\u001B[0;0;${code};0;0;1_`;

describe('what a person types on its way into the console of Windows', () => {
  it.each([
    ['the numero sign', '\u2116', 0x2116], ['a dash', '\u2014', 0x2014], ['the euro', '\u20AC', 0x20AC], ['a quotation mark', '\u00AB', 0xAB], ['dots', '\u2026', 0x2026],
    ['a bracket, which a Russian keyboard does not have', '[', 0x5B], ['the sign before the name of a file', '@', 0x40], ['the last one of the plain keyboard', '~', 0x7E], ['the first one', '!', 0x21],
  ])('%s goes as a key: the console would make Alt and a number of it, and some agents throw that away', (_what, sign, code) => {
    expect(new Keys().from(`a${sign}b`)).toBe(`a${key(code)}b`);
  });

  it.each([
    ['plain text and what a key sends', 'ls la 12\r\u001B[A\u0003\u007F\t\n'],
    ['what a key sends with something held, and one in the other way', '\u001B[1;5C\u001BOP\u001Bd\u001B/'],
    ['a sign that is pressed with Alt', '\u001B\u2116'],
    ['the mouse, and that somebody looks there', '\u001B[<0;10;20M\u001B[I'],
    ['Escape', '\u001B'],
    ['a letter of any language', '\u043F\u0440\u0438\u0432\u0435\u0442 \u4F60\u597D \u00E9'],
    ['a sign that takes two places in the text', '\u{1F642}'],
  ])('%s goes as it is', (_what, text) => {
    expect(new Keys().from(text)).toBe(text);
  });

  it('of a text that is pasted all signs go as keys, and what stands around it does not', () => {
    const row = '\u001B[13;28;10;1;16;1_\u001B[13;28;10;0;16;1_';
    expect(new Keys().from('\u001B[200~a[1]\r\nb\rc\n\u001B[201~\r')).toBe(`\u001B[200~a${key(0x5B)}1${key(0x5D)}${row}b${row}c${row}\u001B[201~\r`);
  });

  it('after such a sign Escape goes as a key too: the console would wait for what comes after it, and nobody could stop an agent', () => {
    const keys = new Keys();
    keys.from('\u2116');
    expect([keys.from('\u001B'), keys.from('a'), keys.from('\u001B[A'), keys.from('\u001Bd')]).toStrictEqual(['\u001B[27;1;27;1;0;1_\u001B[27;1;27;0;0;1_', 'a', '\u001B[A', '\u001Bd']);
  });
});
