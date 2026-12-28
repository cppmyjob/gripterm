import { expect, it } from 'vitest';
import type { Address } from '../terminal/address';
import { stepFrom } from './step';

const at = (number: number): Address => ({ machine: 'home', number });
const listed = [1, 2, 3].map((number) => ({ address: at(number) }));

it.each([
  ['up from the end', 3, 'up', { before: at(2) }],
  ['up from the middle', 2, 'up', { before: at(1) }],
  ['down from the beginning', 1, 'down', { before: at(3) }],
  ['down from the middle is the end', 2, 'down', { before: null }],
  ['up from the beginning is no step', 1, 'up', null],
  ['down from the end is no step', 3, 'down', null],
  ['somebody who is not in the list has no step', 7, 'up', null],
] as const)('%s', (_what, number, way, step) => {
  expect(stepFrom(listed, at(number), way)).toStrictEqual(step);
});
