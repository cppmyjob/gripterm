import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { writeWhole } from './whole-file';
import { ON_WINDOWS } from '../testing/this-system';

let folder = '';
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-file-')); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

it('writes, and writes over what was there, and leaves nothing beside it', () => {
  const file = path.join(folder, 'deeper/a.txt');
  writeWhole(file, 'one');
  writeWhole(file, 'two');
  expect(readFileSync(file, 'utf8')).toBe('two');
  expect(readdirSync(path.dirname(file))).toStrictEqual(['a.txt']);
});

it.runIf(ON_WINDOWS)('says so when it cannot, and leaves the old one as it was and nothing beside it', () => {
  const file = path.join(folder, 'a.txt');
  writeWhole(file, 'one');
  // Somebody has it open and does not let go: Windows puts no other file in its place.
  const reader = openSync(file, 'r');
  expect(() => { writeWhole(file, 'two'); }).toThrow(/EPERM|EBUSY|EACCES/u);
  closeSync(reader);
  expect(readFileSync(file, 'utf8')).toBe('one');
  expect(readdirSync(folder)).toStrictEqual(['a.txt']);
});
