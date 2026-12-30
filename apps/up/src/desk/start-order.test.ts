import type { Address, Terminal } from '@gripterm/core';
import { expect, it } from 'vitest';
import { startOrder } from './start-order';

const at = (number: number): Address => ({ machine: 'home', number });
const one = (number: number, group?: number): Pick<Terminal, 'address' | 'group'> => ({ address: at(number), ...(group === undefined ? {} : { group }) });
const numbers = (all: readonly Address[]): readonly number[] => all.map(({ number }) => number);

it('the one the person has had in front is started first, then whoever has a number in the list, and those who belong to them after that', () => {
  const terminals = [one(1, 1), one(4, 1), one(5, 1), one(2), one(3, 3), one(6, 3)];
  const running = [1, 4, 5, 2, 3, 6].map(at);
  expect([numbers(startOrder(running, terminals, at(5))), numbers(startOrder(running, terminals, undefined)), numbers(startOrder([4, 2].map(at), terminals, at(9)))]).toStrictEqual([[5, 1, 2, 3, 4, 6], [1, 2, 3, 4, 5, 6], [2, 4]]);
});
