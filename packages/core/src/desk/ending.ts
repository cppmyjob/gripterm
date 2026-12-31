import type { Deed } from '../command/command';
import { type Address, sameAddress } from '../terminal/address';
import { inTheMiddle } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change } from './desk';
import { LEAVES_AFTER_MS, withLeaving } from './leaving';
import { hasOpened } from './links';
import { type Outcome, done, refused } from './outcome';
import { withoutWaiting } from './owed';

const NOT_YOURS = 'You can close only a terminal you have opened from here, as long as neither of you has gone on to another conversation.';
const OF_THE_PERSON = 'The person has taken part there. Ask them to close it.';

/** The agent in this terminal wants another one closed. Whoever has heard that no answer comes waits for none. */
export function end(desk: Desk, terminal: Terminal, { other: number, when }: Pick<Extract<Deed, { kind: 'end' }>, 'other' | 'when'>): Outcome {
  const other = desk.terminals.find(({ address }) => address.number === number);
  if (other === undefined || !hasOpened(terminal, other)) return refused(NOT_YOURS);
  // Of one from an older program nobody knows it.
  if (other.hadPerson !== false) return refused(OF_THE_PERSON);
  const { answers, expects = null, saidStop = false, address } = other;
  const hasHeard = answers !== undefined && (expects === null || saidStop);
  return done(change(desk, address, { closedBy: terminal.name, closes: when === 'now' ? 'now' : hasHeard ? 'answered' : 'done' }));
}

/** Those an agent wants closed at once. What the person has done there since counts for more. */
export const toCloseAtOnce = ({ terminals }: Desk): readonly Address[] => terminals.filter(({ closes, hadPerson }) => closes === 'now' && hadPerson === false).map(({ address }) => address);

/** One that is free goes as with the button of the person, and can be had back. One in the middle of something is stopped, and only the list still says so for a moment. Nobody waits for its answer any more. */
export function closeWanted(desk: Desk, { address, state }: Terminal, now: number): Outcome {
  const isOver = inTheMiddle(state);
  const before = change(isOver ? withoutWaiting(desk, address.number) : desk, address, { expects: null });
  const last = before.terminals.filter((one) => sameAddress(one.address, address));
  const leaving = last.reduce((all, one) => withLeaving({ ...before, leaving: all }, one, { since: now, byItself: true, ...(isOver ? { isOver } : {}) }), before.leaving ?? []);
  return done({ ...before, terminals: before.terminals.filter((one) => !last.includes(one)), leaving }, ...(isOver ? [{ kind: 'stop', terminal: address } as const] : []), { kind: 'close-later', terminal: address, afterMs: LEAVES_AFTER_MS });
}
