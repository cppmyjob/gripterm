import { describe, expect, it } from 'vitest';
import { isOfTheFolder, nameFor } from './names';

describe('the name of a new terminal', () => {
  it.each([
    ['what the person wrote', '  Checkout tests ', 'C:\\work\\shop', [], 'Checkout tests'],
    ['the last part of the folder when nothing was written', '   ', 'C:\\work\\shop', [], 'shop'],
    ['the same on any system', '', '/home/me/shop/', [], 'shop'],
    ['a disk when there is nothing but the disk', '', 'C:\\', [], 'C:'],
    ['a word when there is nothing at all', '', '/', [], 'terminal'],
    ['the next number when the name is taken', 'shop', 'C:\\work\\shop', ['shop', 'shop 2'], 'shop 3'],
    ['the same letters in another case are the same name', 'Shop', 'C:\\work\\shop', ['shop'], 'Shop 2'],
  ])('%s', (_what, wanted, folder, taken, name) => {
    expect(nameFor(wanted, folder, taken)).toBe(name);
  });

  it('is never longer than the list can show, also with a number', () => {
    const long = 'a'.repeat(80);
    const first = nameFor(long, '/', []);
    expect(first).toHaveLength(60);
    expect(nameFor(long, '/', [first])).toBe(`${'a'.repeat(58)} 2`);
  });

  it.each<[string, string, boolean]>([
    ['shop', 'C:\\work\\shop', true], ['Shop 12', 'C:\\work\\shop', true], ['shop 2', '/home/me/shop/', true], ['terminal', '/', true],
    ['shop-39', 'C:\\work\\shop', false], ['shop two', 'C:\\work\\shop', false], ['the shop', 'C:\\work\\shop', false], ['', 'C:\\work\\shop', false],
    [nameFor('', `/${'a'.repeat(80)}`, ['a'.repeat(60)]), `/${'a'.repeat(80)}`, true],
  ])('%s of a terminal in %s is the name of the folder: %s', (name, folder, isIts) => {
    expect(isOfTheFolder(name, folder)).toBe(isIts);
  });

  it('does not cut a sign that is made of several', () => {
    const typist = '\u{1F469}\u200D\u{1F4BB}';
    expect(nameFor(`${'a'.repeat(59)}${typist}b`, '/', [])).toBe(`${'a'.repeat(59)}${typist}`);
  });
});
