import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { type FileHandle, chmod, open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Letters } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stampOf } from './read-file';
import { saveFile } from './save-file';

const UTF_8: Letters = { name: 'utf-8', marked: false };
let folder = '';
let file = '';
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'gripterm-save-'));
  file = path.join(folder, 'a.ts');
});
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

const put = (content: Buffer | string): string => {
  writeFileSync(file, content);
  return stampOf(readFileSync(file));
};
const save = async (text: string, stamp: string | null, letters = UTF_8): ReturnType<typeof saveFile> => await saveFile({ path: file, text, stamp, letters }, 'en-US');

describe('a text goes back to the disk', () => {
  it('and only what was changed is changed: the ends of the lines and the mark stay', async () => {
    const stamp = put('\uFEFFa\r\n- [ ] b\r\nc');
    expect(await save('a\n- [x] b\nc', stamp, { name: 'utf-8', marked: true })).toStrictEqual({ stamp: stampOf(readFileSync(file)), now: null });
    expect(readFileSync(file, 'utf8')).toBe('\uFEFFa\r\n- [x] b\r\nc');
  });

  it('a shorter one leaves nothing of the old one behind', async () => {
    const stamp = put('a long line\n'.repeat(100));
    await save('short', stamp);
    expect(readFileSync(file, 'utf8')).toBe('short');
  });

  it('in the letters it was read in', async () => {
    const stamp = put(Buffer.from([0xCF, 0xF0]));
    await save('\u041F\u0440!', stamp, { name: 'windows-1251', marked: false });
    expect(readFileSync(file)).toStrictEqual(Buffer.from([0xCF, 0xF0, 0x21]));
  });

  it('one that is made anew ends its lines as it did', async () => {
    await save('a\nb\n', null, { ...UTF_8, ends: '\r\n' });
    expect(readFileSync(file, 'utf8')).toBe('a\r\nb\r\n');
  });

  it('but never over bytes that say nothing in these letters: they would be lost', async () => {
    const before = Buffer.from([0x2D, 0x20, 0x5B, 0x20, 0x5D, 0x20, 0xCF, 0xF0]);
    expect(await save('- [x] \uFFFD\uFFFD', put(before))).toStrictEqual({ refused: 'Some of its signs say nothing in these letters and would be lost. Choose other letters to change the file.' });
    expect(readFileSync(file)).toStrictEqual(before);
    // The person has seen them, and wants their own text instead.
    expect(await saveFile({ path: file, text: 'mine', stamp: stampOf(before), letters: UTF_8, insists: true }, 'en-US')).toMatchObject({ now: null });
    expect(readFileSync(file, 'utf8')).toBe('mine');
  });

  it('one that was not there is made', async () => {
    expect(await save('new\n', null)).toStrictEqual({ stamp: stampOf(Buffer.from('new\n')), now: null });
    expect(readFileSync(file, 'utf8')).toBe('new\n');
  });
});

describe('nothing is written', () => {
  it('when somebody else has written meanwhile: theirs comes back', async () => {
    const stamp = put('mine\n');
    const theirs = put('of the agent\n');
    expect(await save('mine too\n', stamp)).toMatchObject({ stamp: null, now: { text: 'of the agent\n', stamp: theirs } });
    expect(readFileSync(file, 'utf8')).toBe('of the agent\n');
  });

  it('when the file is gone, and when one has appeared where there was none', async () => {
    expect(await save('b', 'of a file that was there')).toStrictEqual({ stamp: null, now: null });
    expect(existsSync(file)).toBe(false);
    put('of the agent\n');
    expect(await save('b', null)).toMatchObject({ stamp: null, now: { text: 'of the agent\n' } });
  });

  it('when a sign has no place in the letters of the file', async () => {
    const refused = { refused: '\u201C\u0444\u201D is not among the letters this file is written in (windows-1252). Nothing was saved.' };
    const letters: Letters = { name: 'windows-1252', marked: false };
    const stamp = put(Buffer.from([0xE9]));
    expect(await save('\u0444', stamp, letters)).toStrictEqual(refused);
    // One that nobody can see has a number.
    expect(await save('one\u200Btwo', stamp, letters)).toStrictEqual({ refused: 'U+200B is not among the letters this file is written in (windows-1252). Nothing was saved.' });
    expect(readFileSync(file)).toStrictEqual(Buffer.from([0xE9]));
    rmSync(file);
    expect(await save('\u0444', null, letters)).toStrictEqual(refused);
    expect(existsSync(file)).toBe(false);
  });

  it('when the file is locked, and when its folder is gone', async () => {
    const stamp = put('a');
    await chmod(file, 0o444);
    expect(await save('b', stamp)).toStrictEqual({ refused: 'Windows does not let anybody here open this file. It may be locked against writing.' });
    await chmod(file, 0o666);
    expect(await saveFile({ path: path.join(folder, 'nowhere/a.ts'), text: 'b', stamp: null, letters: UTF_8 }, 'en-US')).toStrictEqual({ refused: 'This file is not there any more.' });
  });

  it('when something that is no text has come to its place', async () => {
    const stamp = put('a');
    put(Buffer.from([0, 1]));
    expect(await save('b', stamp)).toStrictEqual({ refused: 'This file is no text any more. Nothing was saved.' });
    expect(await saveFile({ path: folder, text: 'b', stamp: null, letters: UTF_8 }, 'en-US')).toStrictEqual({ refused: 'This is a folder.' });
  });

  it('and theirs is read in the letters the person knows, unless it says itself in which it is written', async () => {
    const letters: Letters = { name: 'koi8-r', marked: false };
    put(Buffer.from([0xC0]));
    expect(await save('b', 'an older one', letters)).toMatchObject({ now: { text: '\u044E', letters } });
    put('\u0444');
    expect(await save('b', 'an older one', letters)).toMatchObject({ now: { text: '\u0444', letters: UTF_8 } });
  });
});

describe('another program has the file open', () => {
  it('for a moment, and it is waited for', async () => {
    const stamp = put('a');
    const reader = await open(file, 'r');
    setTimeout(() => { void reader.close(); }, 60);
    expect(await save('b', stamp)).toMatchObject({ now: null });
    expect(readFileSync(file, 'utf8')).toBe('b');
  });

  it.runIf(process.platform === 'win32')('and keeps it: then nothing is written', async () => {
    const stamp = put('a');
    const reader = await open(file, 'r');
    expect(await save('b', stamp)).toStrictEqual({ refused: 'Another program holds this file. Try again in a moment.' });
    await reader.close();
    expect(readFileSync(file, 'utf8')).toBe('a');
  });
});

describe('a disk that refuses in the middle', () => {
  const refusing = async (times: number): Promise<{ readonly mockRestore: () => void }> => {
    const probe = await open(file, 'r');
    const kind = Object.getPrototypeOf(probe) as FileHandle;
    await probe.close();
    const spy = vi.spyOn(kind, 'truncate');
    for (let time = 0; time < times; time += 1) spy.mockRejectedValueOnce(new Error('The disk is full.'));
    return spy;
  };

  it('leaves the old text', async () => {
    const stamp = put('the old text');
    const spy = await refusing(1);
    expect(await save('new', stamp)).toStrictEqual({ refused: 'The disk is full.' });
    spy.mockRestore();
    expect(readFileSync(file, 'utf8')).toBe('the old text');
  });

  it('and does not take the old one either: the person hears of it', async () => {
    const stamp = put('the old text');
    const spy = await refusing(2);
    expect(await save('new', stamp)).toStrictEqual({ refused: 'The disk has refused in the middle, and the old text could not be put back. Look at the file before you go on.' });
    spy.mockRestore();
  });
});
