import { type Desk, type Done, NO_BOARD, laneOf } from '@gripterm/core';
import { expect, it } from 'vitest';
import { boardLetter } from './board';
import { doneIn } from './done';
import { readProgramLetter, writeLetter } from './letters';

const DAY = 86_400_000;
const NOW = 400 * DAY;
const done = (number: number, daysAgo: number, workflow = 'shop'): Done => ({ card: { address: { machine: 'home', number }, name: `task ${number}`, agent: 'first', folder: 'C:\\secret', conversation: { id: 'secret' }, stands: { at: { workflow, stage: 'pr' } }, closedAt: 5 }, at: NOW - daysAgo * DAY, stages: [{ name: 'PR', ms: 7000, times: 2 }] });
const deskOf = (...all: readonly Done[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 99, terminals: [], board: { ...NO_BOARD, lanes: [laneOf('shop', '{"stages":["PR"]}', undefined), laneOf('blog', '{"stages":["PR"]}', undefined), laneOf('empty', '{"stages":["PR"]}', undefined)], done: all } });
const numbers = (desk: Desk, behind: number | null, workflow = 'shop'): readonly unknown[] => { const { done: shown, isMore } = doneIn(desk, { workflow, behind }, NOW); return [shown.map(({ address }) => address.number).join(' '), isMore]; };

it('the board says how much was done in each workflow of late, and nothing where nothing ever was', () => {
  const letter = boardLetter(deskOf(done(1, 2), done(2, 29), done(3, 31), done(4, 31, 'blog')), NOW);
  expect(letter.lanes.map(({ id, done: count }) => [id, count])).toStrictEqual([['shop', 2], ['blog', 0], ['empty', undefined]]);
  expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
});

it('the list has what was done there of late, the last one first, and no folder and no conversation', () => {
  const desk = deskOf(done(3, 40), done(1, 5), done(9, 1, 'blog'), done(2, 2), done(5, 50, 'SHOP'));
  expect([numbers(desk, null), numbers(desk, 1), numbers(desk, 5), numbers(desk, null, 'empty')]).toStrictEqual([['2 1', true], ['3 5', false], ['', false], ['', false]]);
  expect(doneIn(desk, { workflow: 'blog', behind: null }, NOW).done).toStrictEqual([{ address: { machine: 'home', number: 9 }, name: 'task 9', agoMs: DAY, stages: [{ name: 'PR', ms: 7000, times: 2 }] }]);
});

it('when there is nothing of late it begins with the last there is, and the others come fifty at a time', () => {
  const desk = deskOf(...Array.from({ length: 120 }, (_one, place) => done(place + 1, 100 + place)));
  const counts = [null, 50, 100].map((behind) => doneIn(desk, { workflow: 'shop', behind }, NOW)).map(({ done: shown, isMore }) => [shown.length, shown[0]?.address.number, isMore]);
  expect(counts).toStrictEqual([[50, 1, true], [50, 51, true], [20, 101, false]]);
});
