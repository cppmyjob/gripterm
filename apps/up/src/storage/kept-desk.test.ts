import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { boardOf, withDoneBefore } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Journal } from '../journal';
import { KeptDesk } from './kept-desk';

let folder = '';
let said: string[] = [];
beforeEach(() => { [folder, said] = [mkdtempSync(path.join(tmpdir(), 'gripterm-desk-')), []]; });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

const inData = (...parts: readonly string[]): string => path.join(folder, ...parts);
const open = (): KeptDesk => new KeptDesk({ folder, machineName: 'Home', journal: new Journal(folder), complain: (words) => { said.push(words); } });
const card = (number: number, over: object = {}): object => ({ number, name: `task ${number}`, agent: 'first', folder: '/work', conversation: null, stands: { at: { workflow: 'shop', stage: 'plan' } }, closedAt: 7, ...over });
const write = (name: string, text: string): void => { writeFileSync(inData(name), text); };

it('the list, the work for later and what is done are one desk, and each is written into its own file', () => {
  mkdirSync(inData('done'));
  write('desk.json', JSON.stringify({ version: 1, nextNumber: 3, terminals: [], closed: [card(2)] }));
  write('tasks.json', JSON.stringify({ version: 1, tasks: [card(5, { words: 'look' })] }));
  write('done/2027-01.jsonl', `${JSON.stringify(card(1, { doneAt: Date.parse('2027-01-01T10:00:00Z'), stages: [] }))}\n{"cut off`);
  const kept = open();
  const desk = withDoneBefore(kept.desk, kept.done());
  const { closed, done } = boardOf(desk);
  expect([closed.map(({ address, later }) => [address.number, later?.words]), done.map((one) => one.card.address.number), desk.nextNumber, kept.running, said]).toStrictEqual([[[2, undefined], [5, 'look']], [1], 6, [], []]);
  expect(readFileSync(inData('log.txt'), 'utf8')).toContain('1 of 2 lines of what was done in 2027-01 cannot be read');
  // All three are others now.
  kept.write({ ...desk, board: { ...boardOf(desk), closed: [], done: [] } });
  kept.end();
  const again = open();
  expect([again.desk.board, again.desk.nextNumber, again.done()]).toStrictEqual([undefined, 6, []]);
});

describe('a disk that refuses one of the three', () => {
  beforeEach(() => { vi.useFakeTimers({ now: Date.parse('2027-01-02T10:00:00Z') }); });
  afterEach(() => { vi.useRealTimers(); });
  /** Nobody writes into a folder like into a file, and nobody puts a file in its place. */
  const holds = (name: string): void => { rmSync(inData(name), { force: true, recursive: true }); mkdirSync(inData(name, 'kept'), { recursive: true }); };
  const lets = (name: string): void => { rmSync(inData(name), { recursive: true }); };
  const numbers = (kept: KeptDesk): readonly (readonly number[])[] => { const { closed, done } = boardOf(withDoneBefore(kept.desk, kept.done())); return [closed.map(({ address }) => address.number), done.map((one) => one.card.address.number)]; };

  it('costs nothing that is done: as long as its month does not take that, its card is written down as it stood on the board', () => {
    write('desk.json', JSON.stringify({ version: 1, nextNumber: 3, terminals: [], closed: [card(2)] }));
    const kept = open();
    const [done = null] = boardOf(kept.desk).closed;
    if (done === null) throw new Error('There is no card.');
    holds('done/2027-01.jsonl');
    kept.write({ ...kept.desk, board: { ...boardOf(kept.desk), closed: [], done: [{ card: done, at: Date.now(), stages: [] }] } });
    expect(numbers(open())).toStrictEqual([[2], []]);
    // A moment later it takes it, and the card goes from the list.
    lets('done/2027-01.jsonl');
    vi.advanceTimersByTime(5000);
    expect(numbers(open())).toStrictEqual([[], [2]]);
    kept.end();
  });

  it('costs no work that somebody has just begun with: it lies there for later until its terminal is written down', () => {
    write('tasks.json', JSON.stringify({ version: 1, tasks: [card(5, { words: 'look' })] }));
    const kept = open();
    holds('desk.json');
    kept.write({ ...kept.desk, nextNumber: 7, board: { ...boardOf(kept.desk), closed: [] } });
    const words = (): unknown => (JSON.parse(readFileSync(inData('tasks.json'), 'utf8')) as { readonly tasks: readonly { readonly words?: string }[] }).tasks.map((one) => one.words);
    expect(words()).toStrictEqual(['look']);
    lets('desk.json');
    vi.advanceTimersByTime(5000);
    expect([words(), open().desk.nextNumber]).toStrictEqual([[], 7]);
    kept.end();
  });
});

it('whoever cannot be read is put aside and told of, and the others are there all the same', () => {
  write('desk.json', 'no list');
  write('tasks.json', 'no work');
  expect(boardOf(open().desk).closed).toStrictEqual([]);
  expect([said.map((words) => words.replace(/: .*/u, '')), readdirSync(folder).filter((name) => name.includes('unreadable')).length]).toStrictEqual([['The list of terminals could not be read. It was put aside', 'What lay on the board for later could not be read. It was put aside'], 2]);
});
