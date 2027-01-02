import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Draft } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Drafts } from './drafts';

const draft = (way: string, text: string): Draft => ({ path: `C:\\shop\\${way}`, text, stamp: 'one', letters: { name: 'utf-8', marked: false } });
let folder = '';
let complaints: string[] = [];
/** The program as it is after a start. */
const open = (): Drafts => new Drafts(folder, (words) => { complaints.push(words); });
const names = (): readonly string[] => readdirSync(path.join(folder, 'drafts'));
const textsIn = (drafts: Drafts): readonly string[] => drafts.all.map(({ text }) => text).toSorted();

beforeEach(() => { vi.useFakeTimers(); folder = mkdtempSync(path.join(tmpdir(), 'gripterm-drafts-')); complaints = []; });
afterEach(() => { vi.useRealTimers(); rmSync(folder, { recursive: true, force: true }); });

it('what was not saved is there again when the program has fallen, as it was written last, until it is saved or taken back', () => {
  const before = open();
  before.keep(draft('src\\Cart.ts', 'half'));
  before.keep(draft('SRC\\cart.ts', 'half a phrase'));
  before.keep(draft('README.md', '# Shop'));
  expect(open().all.map(({ text }) => text).toSorted()).toStrictEqual(['# Shop', 'half a phrase']);
  expect(open().of('c:\\shop\\src\\cart.ts')).toStrictEqual(draft('SRC\\cart.ts', 'half a phrase'));
  open().forget('C:\\SHOP\\src\\cart.ts');
  expect([open().all.map(({ text }) => text), names()]).toStrictEqual([['# Shop'], [expect.stringMatching(/^[\da-f]+\.json$/u)]]);
  expect(complaints).toStrictEqual([]);
});

it('one that cannot be read is put aside and told, and costs no other one', () => {
  open().keep(draft('a.ts', 'one'));
  const [name = ''] = names();
  open().keep(draft('b.ts', 'two'));
  writeFileSync(path.join(folder, 'drafts', name), '{ half');
  expect(open().all.map(({ text }) => text)).toStrictEqual(['two']);
  expect(complaints).toStrictEqual([expect.stringMatching(/^What was written into a file and not saved could not be read\. It was put aside: .*unreadable/u)]);
  expect(open().all).toHaveLength(1);
});

it('a disk that refuses costs only what a fall would cost, and that is said once', () => {
  const now = open();
  // A file has the place of the folder.
  writeFileSync(path.join(folder, 'drafts'), '');
  for (const text of ['two', 'three']) now.keep(draft('a.ts', text));
  expect([now.all.map(({ text }) => text), complaints]).toStrictEqual([['three'], []]);
  vi.advanceTimersByTime(120_000);
  expect(complaints.splice(0)).toStrictEqual([expect.stringMatching(/^What is written into a file and not saved could not be written: /u)]);
  rmSync(path.join(folder, 'drafts'));
  // Nobody can open one at the start. It is missing, and the person hears it. Nothing is written over it: it is put aside when there is something new.
  for (const [way, text] of [['a.ts', 'one'], ['b.ts', 'two']] as const) open().keep(draft(way, text));
  const name = names().find((one) => readFileSync(path.join(folder, 'drafts', one), 'utf8').includes('"one"')) ?? '';
  // A folder has its place, and nobody reads that.
  rmSync(path.join(folder, 'drafts', name));
  mkdirSync(path.join(folder, 'drafts', name, 'kept'), { recursive: true });
  const then = open();
  expect([then.all.map(({ text }) => text), complaints.splice(0)]).toStrictEqual([['two'], [expect.stringMatching(/^What was written into a file and not saved cannot be opened now, so it is missing\. It was left as it is: .*json/u)]]);
  for (const text of ['new', 'newer']) then.keep(draft('a.ts', text));
  expect([open().all.map(({ text }) => text).toSorted(), complaints]).toStrictEqual([['newer', 'two'], [expect.stringMatching(/^There is something new in the place of it\. What was there before was put aside: .*unreadable/u)]]);
  expect(names().filter((one) => one.includes('unreadable')).map((one) => existsSync(path.join(folder, 'drafts', one, 'kept')))).toStrictEqual([true]);
});

it('the one whose file somebody holds is written as soon as that is free, or at the end of the program, and keeps no other one from the disk. Nobody has to hear of it', () => {
  const now = open();
  now.keep(draft('a.ts', 'one'));
  const [name = ''] = names();
  const file = path.join(folder, 'drafts', name);
  // While a folder has its place nobody writes there.
  const isHeld = (is: boolean): void => { rmSync(file, { recursive: true, force: true }); if (is) mkdirSync(path.join(file, 'held'), { recursive: true }); };
  isHeld(true);
  for (const [way, text] of [['a.ts', 'two'], ['b.ts', 'three']] as const) now.keep(draft(way, text));
  expect(names().filter((one) => one !== name).map((one) => readFileSync(path.join(folder, 'drafts', one), 'utf8'))).toStrictEqual([expect.stringContaining('"three"')]);
  isHeld(false);
  vi.advanceTimersByTime(5000);
  expect(textsIn(open())).toStrictEqual(['three', 'two']);
  isHeld(true);
  now.keep(draft('a.ts', 'four'));
  isHeld(false);
  now.end();
  expect([textsIn(open()), complaints]).toStrictEqual([['four', 'three'], []]);
});
