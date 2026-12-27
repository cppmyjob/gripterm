import { describe, expect, it } from 'vitest';
import type { TerminalState } from '../terminal/state';
import { nextWaiting } from './next-waiting';

const WAITS: TerminalState = { kind: 'waiting', about: null };
const WORKS: TerminalState = { kind: 'working' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const list = (...states: readonly TerminalState[]): readonly { address: ReturnType<typeof at>; state: TerminalState }[] => states.map((state, index) => ({ address: at(index + 1), state }));

describe('where the key "take me to the one who waits" leads', () => {
  it.each([
    ['the first one, from nowhere', list(WORKS, WAITS, WAITS), null, at(2)],
    ['the next one after this', list(WAITS, WORKS, WAITS), at(1), at(3)],
    ['round the end of the list', list(WAITS, WORKS, WAITS), at(3), at(1)],
    ['past those who do not wait', list(WAITS, WORKS, WORKS), at(2), at(1)],
    ['nowhere else when only this one waits', list(WORKS, WAITS), at(2), at(2)],
    ['nowhere when nobody waits', list(WORKS, WORKS), at(1), null],
    ['the first one when the terminal before has gone', list(WORKS, WAITS), at(9), at(2)],
  ])('%s', (_what, terminals, from, to) => {
    expect(nextWaiting(terminals, from)).toStrictEqual(to);
  });
});
