import type { LettersName } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { decode, encode, plainEnds, withEnds } from './text';

const bytes = (...all: readonly number[]): Buffer => Buffer.from(all);

describe('the letters of a text', () => {
  it.each<[string, Buffer, string, LettersName, boolean]>([
    ['the usual ones', Buffer.from('a\u0444\u20AC'), 'a\u0444\u20AC', 'utf-8', false],
    ['with a mark before them', Buffer.from('\uFEFFa'), 'a', 'utf-8', true],
    ['two bytes for each', Buffer.concat([bytes(0xFF, 0xFE), Buffer.from('a\u0444', 'utf16le')]), 'a\u0444', 'utf-16le', true],
    ['and the larger one first', bytes(0xFE, 0xFF, 0, 0x61, 0x04, 0x44), 'a\u0444', 'utf-16be', true],
    ['nothing at all', bytes(), '', 'utf-8', false],
  ])('%s', (_what, buffer, text, name, marked) => {
    expect(decode(buffer, 'en-US')).toStrictEqual({ text, letters: { name, marked }, guessed: false, exact: true });
    expect(encode(text, { name, marked })).toStrictEqual(buffer);
  });

  it('of an old Windows are guessed by the language of the person, and that is said', () => {
    const word = bytes(0xCF, 0xF0, 0xE8, 0xE2, 0xE5, 0xF2);
    expect(decode(word, 'ru-RU')).toStrictEqual({ text: '\u041F\u0440\u0438\u0432\u0435\u0442', letters: { name: 'windows-1251', marked: false }, guessed: true, exact: true });
    expect(decode(bytes(0x80), 'de-DE')).toMatchObject({ text: '\u20AC', letters: { name: 'windows-1252' }, guessed: true });
  });

  it('come with the way most of the lines end, when it is not the plain one', () => {
    const endsOf = (text: string): unknown => decode(Buffer.from(text), 'en-US')?.letters.ends;
    expect([endsOf('a\r\nb\r\nc\n'), endsOf('a\rb\r'), endsOf('a\nb\nc\r\n'), endsOf('a')]).toStrictEqual(['\r\n', '\r', undefined, undefined]);
  });

  it('are the ones the person has chosen, when they know better', () => {
    expect(decode(bytes(0xC0, 0xD1), 'en-US', 'koi8-r')).toStrictEqual({ text: '\u044E\u044F', letters: { name: 'koi8-r', marked: false }, guessed: false, exact: true });
    expect(decode(Buffer.from('\u0444'), 'en-US', 'windows-1251')?.letters.name).toBe('windows-1251');
  });

  it.each<LettersName>(['windows-1251', 'windows-1252', 'ibm866', 'koi8-r'])('every one of the 256 bytes comes back as it was: %s', (name) => {
    const all = Buffer.from(Array.from({ length: 256 }, (_, byte) => byte));
    const read = decode(all, 'en-US', name);
    expect(read?.exact).toBe(true);
    expect(encode(read?.text ?? '', { name, marked: false })).toStrictEqual(all);
  });

  it.each<[LettersName, string, readonly number[]]>([
    ['shift_jis', '\u3042A\uFF71', [0x82, 0xA0, 0x41, 0xB1]],
    ['gbk', '\u4F60\u597D', [0xC4, 0xE3, 0xBA, 0xC3]],
    ['big5', '\u4F60', [0xA7, 0x41]],
    ['euc-kr', '\uAC00', [0xB0, 0xA1]],
    ['euc-jp', '\u3042', [0xA4, 0xA2]],
  ])('%s has two bytes for a sign', (name, text, written) => {
    expect(decode(Buffer.from(written), 'en-US', name)).toMatchObject({ text, exact: true });
    expect(encode(text, { name, marked: false })).toStrictEqual(Buffer.from(written));
  });

  it('a text that would not come back as it was says so', () => {
    expect(decode(bytes(0xFF, 0xFE, 0x61), 'en-US')?.exact).toBe(false);
    expect(decode(bytes(0xFF), 'en-US', 'windows-1255')).toMatchObject({ text: '\uFFFD', exact: false });
    expect(decode(bytes(0xC3), 'en-US', 'utf-8')?.exact).toBe(false);
  });

  it('a sign the old letters do not have cannot be written with them, and nobody writes a question mark instead', () => {
    expect(encode('\u0444', { name: 'windows-1252', marked: false })).toBeNull();
    expect(encode('\u{1F642}', { name: 'windows-1251', marked: false })).toBeNull();
    expect(encode('\u20AC', { name: 'windows-1252', marked: false })).toStrictEqual(bytes(0x80));
  });

  it('something that is no text is not taken for one', () => {
    expect(decode(bytes(0x4D, 0x5A, 0, 3), 'en-US')).toBeNull();
  });
});

describe('the ends of the lines', () => {
  it('are all the same for whoever reads', () => {
    expect(plainEnds('a\r\nb\nc\rd')).toBe('a\nb\nc\nd');
  });

  it.each<[string, string, string, string]>([
    ['nothing was changed', 'a\r\nb\r\n', 'a\nb\n', 'a\r\nb\r\n'],
    ['a line was written', 'a\r\nb\r\n', 'a\nnew\nb\n', 'a\r\nnew\r\nb\r\n'],
    ['a line went', 'a\r\nb\r\nc', 'a\nc', 'a\r\nc'],
    ['a file with both keeps each where it was', 'a\r\nb\nc\r\nd\n', 'a\nB\nc\nd\n', 'a\r\nB\nc\r\nd\n'],
    ['and a new line there gets the usual end', 'a\r\nb\nc\r\nd\r\n', 'a\nb\nx\ny\nc\nd\n', 'a\r\nb\nx\r\ny\r\nc\r\nd\r\n'],
    ['the last line had none and is not the last one any more', 'a\r\nb', 'a\nb\nc', 'a\r\nb\r\nc'],
    ['there was only one line', 'a', 'a\nb', 'a\nb'],
    ['everything was taken away', 'a\r\n', '', ''],
  ])('are put back as they were: %s', (_what, before, now, after) => {
    expect(withEnds(before, now)).toBe(after);
  });
});
