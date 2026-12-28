import { expect, it } from 'vitest';
import { inTheMiddle } from './state';

it.each([
  [{ kind: 'working' }, true],
  [{ kind: 'waiting', about: null }, true],
  // Asking once too often costs a click. Not asking may cost somebody their work.
  [{ kind: 'unclear' }, true],
  [{ kind: 'background' }, true],
  [{ kind: 'starting' }, false],
  [{ kind: 'idle' }, false],
  [{ kind: 'stopped', code: 0, why: null }, false],
] as const)('closing %o loses something: %s', (state, loses) => {
  expect(inTheMiddle(state)).toBe(loses);
});
