import { expect, it } from 'vitest';
import { Keys } from './keys';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });

it('a key says whose it is until that terminal gets another one', () => {
  const keys = new Keys();
  const [first, second] = [keys.give(at(1)), keys.give(at(2))];
  expect([first === second, first.length >= 64, keys.whose(first), keys.whose(second), keys.whose('guessed'), keys.whose('')]).toStrictEqual([false, true, at(1), at(2), null, null]);
  const next = keys.give(at(1));
  expect([keys.whose(first), keys.whose(next), keys.whose(second)]).toStrictEqual([null, at(1), at(2)]);
});
