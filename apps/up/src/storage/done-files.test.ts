import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Done } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DoneFiles } from './done-files';

let folder = '';
let journal: string[] = [];
let said: string[] = [];
beforeEach(() => { [folder, journal, said] = [mkdtempSync(path.join(tmpdir(), 'gripterm-done-')), [], []]; });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

const open = (): DoneFiles => new DoneFiles({ folder, at: (number) => ({ machine: 'home', number }), journal: (line) => { journal.push(line); }, complain: (words) => { said.push(words); } });
const inDone = (...parts: readonly string[]): string => path.join(folder, 'done', ...parts);
const lines = (month: string): readonly string[] => readFileSync(inDone(`${month}.jsonl`), 'utf8').split('\n').filter((line) => line !== '');
const numbers = (month: string): readonly unknown[] => lines(month).map((line) => (line.endsWith('}') ? (JSON.parse(line) as { readonly number: number }).number : line));
const entry = (number: number, day: string): Done => ({
  card: { address: { machine: 'home', number }, name: `SHOP-${number}`, written: { name: 'x', at: 3, conversation: null, isKnown: true }, agent: 'first', folder: '/work', conversation: { id: `c${number}` }, works: { model: null, effort: 'high', at: 4 }, note: 'ask Ann', stands: { at: { workflow: 'shop', stage: 'pr' }, trail: { since: 5 } }, closedAt: 7, lastAt: 9 },
  at: Date.parse(`${day}T23:30:00Z`), stages: [{ name: 'Plan', ms: 90_000, times: 2 }],
});
const [OLD, LAST_YEAR, TODAY] = [entry(7, '2026-11-30'), entry(1, '2026-12-31'), entry(2, '2027-01-01')];

describe('what is done', () => {
  it('has a line in the file of its month, and the next time it is all there as it was', () => {
    const files = open();
    expect([files.read(), existsSync(inDone())]).toStrictEqual([[], false]);
    files.write([]);
    files.write([LAST_YEAR, OLD]);
    const before = readFileSync(inDone('2026-12.jsonl'), 'utf8');
    files.write([LAST_YEAR, OLD, TODAY, entry(3, '2026-12-31')]);
    expect([readdirSync(inDone()), numbers('2026-12'), readFileSync(inDone('2026-12.jsonl'), 'utf8').startsWith(before)]).toStrictEqual([['2026-11.jsonl', '2026-12.jsonl', '2027-01.jsonl'], [1, 3], true]);
    expect([open().read(), journal]).toStrictEqual([[OLD, LAST_YEAR, entry(3, '2026-12-31'), TODAY], []]);
  });

  it('goes from the disk with its line, and the others stay as they are. So does a line that nobody can read, and the next one begins below it', () => {
    open().write([LAST_YEAR, entry(3, '2026-12-31')]);
    appendFileSync(inDone('2026-12.jsonl'), '{"doneAt": 17, "number');
    writeFileSync(inDone('notes.txt'), 'mine');
    const files = open();
    const all = files.read();
    expect([all.length, journal]).toStrictEqual([2, ['1 of 3 lines of what was done in 2026-12 cannot be read']]);
    files.write([...all, entry(4, '2026-12-31')]);
    expect(numbers('2026-12')).toStrictEqual([1, 3, '{"doneAt": 17, "number', 4]);
    files.write(all.filter(({ card }) => card.address.number === 3));
    expect([numbers('2026-12'), readFileSync(inDone('notes.txt'), 'utf8')]).toStrictEqual([[3, '{"doneAt": 17, "number'], 'mine']);
  });

  it('what could not be written is still to be done the next time, and nothing is there twice', () => {
    writeFileSync(inDone(), 'This is no folder.');
    const files = new DoneFiles({ folder, at: (number) => ({ machine: 'home', number }), journal: () => undefined });
    const all = [LAST_YEAR, TODAY];
    expect(() => { files.write(all); }).toThrow(/EEXIST|ENOTDIR/u);
    rmSync(inDone());
    files.write(all);
    files.write(all);
    files.write([...all]);
    expect([numbers('2026-12'), numbers('2027-01')]).toStrictEqual([[1], [2]]);
  });

  it('a month that nobody can open now costs only itself. It is left as it is, and so are the others', () => {
    open().write([OLD, LAST_YEAR, TODAY]);
    // Nobody reads a folder like a file, whatever it is called.
    rmSync(inDone('2026-12.jsonl'));
    mkdirSync(inDone('2026-12.jsonl', 'kept'), { recursive: true });
    const files = open();
    const all = files.read();
    expect([all, said.map((words) => words.replace(/: .*/u, ''))]).toStrictEqual([[OLD, TODAY], ['What was done in 2026-12 cannot be read now, so it is missing in the list. It was left as it is']]);
    files.write([...all, entry(4, '2027-01-02')]);
    expect([numbers('2026-11'), existsSync(inDone('2026-12.jsonl', 'kept')), numbers('2027-01')]).toStrictEqual([[7], true, [2, 4]]);
  });

  it('is written anew when something more is known about it', () => {
    const files = open();
    files.write([LAST_YEAR]);
    files.write([{ ...LAST_YEAR, stages: [] }]);
    expect(open().read()).toStrictEqual([{ ...LAST_YEAR, stages: [] }]);
  });
});
