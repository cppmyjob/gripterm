import { expect, it } from 'vitest';
import { keyOf, sameAddress } from './address';

it('tells two machines apart even when the numbers are the same', () => {
  expect(keyOf({ machine: 'home', number: 1 })).not.toBe(keyOf({ machine: 'work', number: 1 }));
  expect(sameAddress({ machine: 'home', number: 1 }, { machine: 'work', number: 1 })).toBe(false);
});

it('knows the same terminal in two objects', () => {
  expect(keyOf({ machine: 'home', number: 7 })).toBe(keyOf({ machine: 'home', number: 7 }));
  expect(sameAddress({ machine: 'home', number: 7 }, { machine: 'home', number: 7 })).toBe(true);
  expect(sameAddress({ machine: 'home', number: 7 }, { machine: 'home', number: 8 })).toBe(false);
});
