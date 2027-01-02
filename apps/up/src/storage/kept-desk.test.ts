import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { boardOf, withDoneBefore } from '@gripterm/core';
import { afterEach, beforeEach, expect, it } from 'vitest';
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

it('whoever cannot be read is put aside and told of, and the others are there all the same', () => {
  write('desk.json', 'no list');
  write('tasks.json', 'no work');
  expect(boardOf(open().desk).closed).toStrictEqual([]);
  expect([said.map((words) => words.replace(/: .*/u, '')), readdirSync(folder).filter((name) => name.includes('unreadable')).length]).toStrictEqual([['The list of terminals could not be read. It was put aside', 'What lay on the board for later could not be read. It was put aside'], 2]);
});
