import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Remark } from '@gripterm/core';
import type { RemarkedFile } from '@gripterm/protocol';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Remarks } from './remarks';

const about = (id: number, words = 'Why?'): Remark => ({ id, from: id, to: id, lines: ['a line'], quote: 'line', skips: 0, words });
const PLAN = 'C:\\shop\\plan.md';
const inPlan = (...remarks: readonly Remark[]): RemarkedFile => ({ path: PLAN, remarks });
let folder = '';
let complaints: string[] = [];
/** The program as it is after a start. */
const open = (): Remarks => new Remarks(folder, (words) => { complaints.push(words); });
const names = (): readonly string[] => readdirSync(path.join(folder, 'remarks'));

beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-remarks-')); complaints = []; });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

it('what is noted in a file is there again after a start, as it was the last, and nothing is left of a file when the last of it goes', () => {
  open().become(inPlan(about(1)));
  open().become(inPlan(about(1, 'How?'), about(2)));
  open().become({ path: 'C:\\shop\\a.ts', remarks: [about(1)] });
  expect([open().of('c:\\shop\\PLAN.md'), names()]).toStrictEqual([inPlan(about(1, 'How?'), about(2)), [expect.any(String), expect.any(String)]]);
  open().become(inPlan());
  expect([open().all, names(), complaints]).toStrictEqual([[{ path: 'C:\\shop\\a.ts', remarks: [about(1)] }], [expect.any(String)], []]);
});

it('those that an agent has go, and no others about the same file: some may have come since', () => {
  open().become(inPlan(about(1), about(2), about(3)));
  const now = open();
  now.drop({ path: PLAN, ids: [1, 3], words: '' });
  expect(open().all).toStrictEqual([inPlan(about(2))]);
  // The page has not heard of it yet, and somebody writes one more there.
  now.become(inPlan(about(1), about(2), about(3), about(4)));
  expect(open().all).toStrictEqual([inPlan(about(2), about(4))]);
  now.drop({ path: PLAN, ids: [2, 4], words: '' });
  now.drop({ path: PLAN, ids: [2], words: '' });
  expect([open().all, names()]).toStrictEqual([[], []]);
});

it('those that an agent has go also when their file has got another name since they were sent', () => {
  const now = open();
  now.become(inPlan(about(1), about(2)));
  now.become(inPlan());
  now.become({ path: 'C:\\shop\\coupons.md', remarks: [about(1), about(2), about(3)] });
  now.drop({ path: PLAN, ids: [1, 2], words: '' });
  expect(open().all).toStrictEqual([{ path: 'C:\\shop\\coupons.md', remarks: [about(3)] }]);
});

it('notes that nobody can read are put aside, and the person hears it', () => {
  open().become(inPlan(about(1)));
  writeFileSync(path.join(folder, 'remarks', names()[0] ?? ''), '{ half');
  expect([open().all, complaints]).toStrictEqual([[], [expect.stringMatching(/^The notes about a file could not be read\. It was put aside: .*unreadable/u)]]);
});
