import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Journal } from './journal';

let folder = '';
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-log-')); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

const read = (name: string): string => readFileSync(path.join(folder, name), 'utf8');

it('writes what happened and when, one line each', () => {
  const journal = new Journal(folder);
  journal.write('started');
  journal.write('two\r\nlines');
  expect(read('log.txt')).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z started\n\d{4}-\d\d-\d\dT[\d:.]+Z two lines\n$/u);
});

it('begins a new file when the old one is long, and keeps one old one', () => {
  writeFileSync(path.join(folder, 'log.txt'), 'x'.repeat(1_048_577));
  new Journal(folder).write('fresh');
  expect(read('log.txt')).toMatch(/fresh\n$/u);
  expect(read('log.txt').length).toBeLessThan(100);
  expect(read('log.old.txt')).toHaveLength(1_048_577);
});

it('a log that cannot be written is no reason to stop working', () => {
  const file = path.join(folder, 'a-file');
  writeFileSync(file, '');
  expect(() => { new Journal(path.join(file, 'below')).write('lost'); }).not.toThrow();
});
