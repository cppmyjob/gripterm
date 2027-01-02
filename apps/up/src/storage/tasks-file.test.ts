import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type ClosedCard, type Desk, NO_BOARD, type Terminal, boardOf } from '@gripterm/core';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DeskFile } from './desk-file';
import { TasksFile } from './tasks-file';

let folder = '';
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-tasks-')); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

const file = (): string => path.join(folder, 'tasks.json');
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const closed = (number: number, over: Partial<ClosedCard> = {}): ClosedCard => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', conversation: null, works: undefined, stands: { at: { workflow: 'shop', stage: 'plan' } }, closedAt: 7, ...over });
const WORKS = { model: { id: 'big', full: 'maker-big-5', title: 'Big' }, effort: 'high', at: 3 };
const TASKS = [closed(5, { later: {}, works: WORKS }), closed(6, { later: { words: '' } }), closed(7, { later: { words: 'look at it' }, stands: { at: null } })];
const deskOf = (cards: readonly ClosedCard[], terminals: readonly Terminal[] = []): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 8, terminals, board: { ...NO_BOARD, closed: cards, order: [7, 5] } });

it('what lies on the board for later is there the next time, with the own words of the person or without. The list of terminals says nothing of it, so an older program leaves it alone', () => {
  const desk = deskOf([closed(4), ...TASKS]);
  new TasksFile(folder).write(desk);
  new DeskFile(folder, 'Home').write(desk);
  expect((JSON.parse(readFileSync(path.join(folder, 'desk.json'), 'utf8')) as { closed: { number: number }[] }).closed.map(({ number }) => number)).toStrictEqual([4]);
  const { desk: again, putAside } = new TasksFile(folder).addTo(deskOf([closed(4)]), 1);
  expect([boardOf(again).closed, boardOf(again).order, putAside]).toStrictEqual([[closed(4), ...TASKS], [7, 5], null]);
});

it('nobody gets a number twice: a new terminal none of theirs, and whoever has begun meanwhile is there once', () => {
  new TasksFile(folder).write(deskOf(TASKS));
  const begun = { address: at(6) } as Terminal;
  const { desk } = new TasksFile(folder).addTo({ ...deskOf([], [begun]), nextNumber: 3 }, 1);
  expect([desk.nextNumber, boardOf(desk).closed.map(({ address }) => address.number)]).toStrictEqual([8, [5, 7]]);
});

it('there is a file only when somebody has put something down, and it is written when the last one is gone', () => {
  const [files, none] = [new TasksFile(folder), deskOf([closed(4)])];
  files.write(none);
  expect([existsSync(file()), files.addTo(none, 1)]).toStrictEqual([false, { desk: none, putAside: null }]);
  files.write(deskOf(TASKS));
  const next = new TasksFile(folder);
  next.addTo(none, 1);
  next.write(none);
  expect(JSON.parse(readFileSync(file(), 'utf8'))).toStrictEqual({ version: 1, tasks: [] });
  writeFileSync(file(), '');
  next.write(none);
  expect(readFileSync(file(), 'utf8')).toBe('');
});

it('a file that nobody can read is put aside', () => {
  for (const text of ['{"version":1,"tasks":[{"number":"seven"}]}', '{"version":2,"tasks":[]}', 'not at all']) {
    writeFileSync(file(), text);
    const { desk, putAside } = new TasksFile(folder).addTo(deskOf([]), 17);
    expect([boardOf(desk).closed, readdirSync(folder), putAside]).toStrictEqual([[], ['tasks.unreadable-17.json'], path.join(folder, 'tasks.unreadable-17.json')]);
  }
});
