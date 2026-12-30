import { oneOfThem } from '../command/expected';
import { type Address, sameAddress } from '../terminal/address';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change } from './desk';
import { hasStopped, isWaitedFor } from './finished';
import { findLeaving } from './leaving';
import { type Outcome, done, refused } from './outcome';

/** All of them, also those who may come back. */
const everybody = ({ terminals, leaving = [] }: Desk): readonly Terminal[] => [...terminals, ...leaving.map(({ terminal }) => terminal)];

/** Also one that is leaving hears of it: it may come back. */
function withChange(desk: Desk, address: Address, difference: Partial<Terminal>): Desk {
  const left = findLeaving(desk, address);
  if (left === undefined) return change(desk, address, difference);
  return { ...desk, leaving: (desk.leaving ?? []).map((one) => (one === left ? { ...left, terminal: { ...left.terminal, ...difference } } : one)) };
}

/** Whoever has opened this terminal has to be told its answer, or that it has stopped without one. An answer takes the place of that: then it is not true any more. */
function withOwed(desk: Desk, { address, origin }: Terminal, word: string | null): Desk {
  const opener = everybody(desk).find((one) => origin?.by === 'agent' && one.address.number === origin.number);
  return opener === undefined ? desk : withChange(desk, opener.address, { owed: [...(opener.owed ?? []).filter(({ from }) => from !== address.number), { from: address.number, answer: word }] });
}

/** Its agent gives one of the answers somebody waits for. */
export function answer(desk: Desk, terminal: Terminal, word: string): Outcome {
  const { address, expects = null } = terminal;
  if (expects === null) return refused('Nobody waits for an answer of this terminal, or it was given already.');
  const meant = oneOfThem(expects, word);
  if (meant === undefined) return refused(`Nobody waits for that. One of these is expected: ${expects.join(', ')}. When none of them fits, give none.`);
  return done(withOwed(change(desk, address, { expects: null }), terminal, meant));
}

/** The person has said it themselves. */
export function withoutOwed(desk: Desk, { address, owed }: Terminal, from: number): Desk {
  const place = (owed ?? []).findIndex((one) => one.from === from);
  return owed === undefined || place === -1 ? desk : change(desk, address, { owed: owed.toSpliced(place, 1) });
}

/**
 * Its agent has heard what came of the terminal with this number, and when that was sent to it
 * a turn begins with it. Or it has heard at once that this one will not come so far, and then
 * nobody has to say so later.
 */
export function withTold(desk: Desk, terminal: Terminal, { from, isSent = false }: { readonly from: number; readonly isSent?: boolean }): Desk {
  const after = withoutOwed(desk, terminal, from);
  if (after === desk) return withChange(desk, { ...terminal.address, number: from }, { saidStop: true });
  return isSent ? change(after, terminal.address, { isDone: false }) : after;
}

/** Nobody waits any more for those the terminal with this number has opened, and it does not have to be told anything. */
export function withoutWaiting(desk: Desk, number: number): Desk {
  const forgets = (one: Terminal): Terminal => (one.origin?.by === 'agent' && one.origin.number === number && (one.expects ?? null) !== null ? { ...one, expects: null } : one);
  return { ...desk, terminals: desk.terminals.map(forgets), ...(desk.leaving === undefined ? {} : { leaving: desk.leaving.map((left) => ({ ...left, terminal: forgets(left.terminal) })) }) };
}

/** Those that look as if they had stopped without the answer somebody waits for. For a moment one looks so whenever somebody has only just sent it something. */
export const inVain = (desk: Desk): readonly Address[] => desk.terminals.filter((terminal) => isWaitedFor(terminal) && hasStopped(everybody(desk), terminal)).map(({ address }) => address);

/** This one has looked so for long enough. Whoever waits for it is told, once. */
export function withStop(desk: Desk, terminal: Terminal): Desk {
  return isWaitedFor(terminal) && hasStopped(everybody(desk), terminal) ? withOwed(change(desk, terminal.address, { saidStop: true }), terminal, null) : desk;
}

/** The desk after something was closed. From those who are gone for good no answer comes any more. */
export function withGone(before: Desk, after: Desk): Desk {
  const isThere = ({ address }: Terminal): boolean => everybody(after).some((one) => sameAddress(one.address, address));
  return everybody(before).filter((one) => isWaitedFor(one) && !isThere(one)).reduce((desk, one) => withOwed(desk, one, null), after);
}
