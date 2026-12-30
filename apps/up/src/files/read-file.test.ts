import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { LettersName } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MOST_OF_A_TEXT, readSomething } from './read-file';

let folder = '';
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-read-')); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

function put(name: string, content: Buffer | string): string {
  const file = path.join(folder, name);
  writeFileSync(file, content);
  return file;
}
const read = async (file: string, known: string | null = null, letters: LettersName | null = null, locale = 'en-US'): ReturnType<typeof readSomething> => await readSomething(file, { known, letters, locale });
const PNG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

describe('a text from the disk', () => {
  it('comes with ends of lines that are all the same, and with a stamp', async () => {
    const file = put('a.ts', 'a\r\nb\r\n');
    expect(await read(file)).toStrictEqual({ isThere: true, picture: null, file: { path: file, text: 'a\nb\n', stamp: expect.stringMatching(/^[0-9a-f]{32}$/u) as string, letters: { name: 'utf-8', marked: false, ends: '\r\n' }, guessed: false, locked: null } });
  });

  it('is not sent again while it is the one the page has', async () => {
    const file = put('a.ts', 'a');
    const first = await read(file);
    const stamp = 'file' in first ? first.file?.stamp ?? '' : '';
    expect(await read(file, stamp)).toStrictEqual({ isThere: true, file: null, picture: null });
    writeFileSync(file, 'b');
    expect(await read(file, stamp)).toMatchObject({ file: { text: 'b' } });
  });

  it('of an older program is read in the letters that are likely, or in those the person says', async () => {
    const file = put('old.vb', Buffer.from([0xCF, 0xF0]));
    expect(await read(file, null, null, 'ru-RU')).toMatchObject({ file: { text: '\u041F\u0440', letters: { name: 'windows-1251' }, guessed: true, locked: null } });
    expect(await read(file, null, 'koi8-r', 'ru-RU')).toMatchObject({ file: { text: '\u043E\u041F', letters: { name: 'koi8-r' }, guessed: false } });
  });

  it('is another one than that whose letters the person has said: when it says them itself that counts for more, and plain signs say nothing', async () => {
    const [WEST, RUSSIAN] = ['windows-1251', '\u0426\u0435\u043D\u0430'] as const;
    const texts = { mark: Buffer.from('\uFEFFx'), today: Buffer.from(RUSSIAN), plain: Buffer.from('x'), old: Buffer.from([0xD6, 0xE5, 0xED, 0xE0]) };
    const lettersOf = async (ofEarlier: boolean): Promise<readonly unknown[]> => await Promise.all(Object.entries(texts).map(async ([name, content]) => {
      const seen = await readSomething(put(`${name}.vb`, content), { known: null, letters: WEST, ofEarlier, locale: 'en-US' });
      return 'file' in seen ? [seen.file?.letters.name, seen.file?.text] : seen;
    }));
    expect(await lettersOf(true)).toStrictEqual([['utf-8', 'x'], ['utf-8', RUSSIAN], [WEST, 'x'], [WEST, RUSSIAN]]);
    // What they say of the text before them holds.
    expect((await lettersOf(false)).map((one) => (one as readonly string[])[0])).toStrictEqual([WEST, WEST, WEST, WEST]);
  });

  it('says when nobody may write it, and when nobody could write it back as it was', async () => {
    const file = put('a.ts', 'a');
    await chmod(file, 0o444);
    expect(await read(file)).toMatchObject({ file: { locked: 'This file is locked against writing.' } });
    await chmod(file, 0o666);
    expect(await read(put('b.txt', Buffer.from([0xC3])), null, 'utf-8')).toMatchObject({ file: { locked: 'Some of its signs say nothing in these letters and would be lost. Choose other letters to change the file.' } });
  });
});

it('a picture comes as a picture, whatever it is called, and only once', async () => {
  const file = put('a.txt', PNG);
  const first = await read(file);
  expect(first).toMatchObject({ file: null, picture: { type: 'image/png', data: PNG.toString('base64') } });
  expect(await read(file, 'picture' in first ? first.picture?.stamp ?? '' : '')).toStrictEqual({ isThere: true, file: null, picture: null });
});

it('one that is not there, or not any more, says so', async () => {
  expect(await read(path.join(folder, 'no.ts'), 'known')).toStrictEqual({ isThere: false, file: null, picture: null });
});

describe('what cannot be shown says why', () => {
  it.each<[string, () => string, string]>([
    ['a folder', () => { mkdirSync(path.join(folder, 'src')); return path.join(folder, 'src'); }, 'This is a folder.'],
    ['something that is no file', () => (process.platform === 'win32' ? '\\\\.\\NUL' : '/dev/null'), 'This is no file somebody could read.'],
    ['a program', () => put('a.exe', Buffer.from([0x4D, 0x5A, 0, 0])), 'This is neither a text nor a picture.'],
    ['one that is only called a picture', () => put('a.png', Buffer.from([0, 1, 2, 3])), 'This is neither a text nor a picture.'],
    ['a large text', () => put('log.txt', Buffer.alloc(MOST_OF_A_TEXT + 1, 'a')), 'This file has 5.0 MB. A text is opened here up to 5 MB, and a picture up to 10 MB.'],
    ['a very large file', () => put('film', Buffer.alloc(12 * 1_048_576, 'a')), 'This file has 12.0 MB. A text is opened here up to 5 MB, and a picture up to 10 MB.'],
  ])('%s', async (_what, make, why) => {
    expect(await read(make())).toStrictEqual({ refused: why });
  });
});
