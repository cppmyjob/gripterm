import { withoutWish } from '../board/cards';
import { oneOfThem } from '../command/expected';
import { type Address, sameAddress } from '../terminal/address';
import type { Owed, Terminal } from '../terminal/terminal';
import { type Desk, change } from './desk';
import { hasStopped, isWaitedFor } from './finished';
import { everybody, withChange } from './leaving';
import { type Outcome, done, refused } from './outcome';
import type { Telling } from './telling';

const isAStop = ({ from, answer: word }: Owed, number: number): boolean => from === number && word === null;
/** That this one has stopped is not true any more. Of its earlier answers they still have to hear. */
export const withoutStop = ({ owed = [] }: Terminal, number: number): readonly Owed[] => (owed.some((one) => isAStop(one, number)) ? owed.filter((one) => !isAStop(one, number)) : owed);

/** Whoever has opened this terminal has to be told its answer, or that it has stopped without one. */
function withOwed(desk: Desk, { address, origin }: Terminal, word: string | null): Desk {
  const opener = everybody(desk).find((one) => origin?.by === 'agent' && one.address.number === origin.number);
  return opener === undefined ? desk : withChange(desk, opener.address, { owed: [...withoutStop(opener, address.number), { from: address.number, answer: word }] });
}

/** With which words it can answer now; null when nobody waits for one. */
const wordsFor = ({ answers, expects = null, hasOneMore = false, isApart = false }: Terminal): readonly string[] | null => expects ?? (hasOneMore && !isApart ? answers ?? null : null);
/** With its answer the last one is given, or the one more that it had. */
const withoutOne = ({ expects = null, closes = null }: Terminal): Partial<Terminal> => ({ expects: null, ...(expects === null ? { hasOneMore: false } : {}), ...(closes === null ? {} : { closes: 'answered' }) });

/** Its agent gives one of the answers somebody waits for. When they have written to it since, and it has not read that yet, they wait for one more. */
export function answer(desk: Desk, terminal: Terminal, word: string): Outcome {
  const { address, mail = [], origin } = terminal;
  const words = wordsFor(terminal);
  if (words === null) return refused('Nobody waits for an answer of this terminal, or it was given already.');
  const meant = oneOfThem(words, word);
  if (meant === undefined) return refused(`Nobody waits for that. One of these is expected: ${words.join(', ')}. When none of them fits, give none.`);
  const isAsked = mail.some(({ from }) => origin?.by === 'agent' && from === origin.number);
  return done(withOwed(change(desk, address, isAsked ? { saidStop: false } : withoutOne(terminal)), terminal, meant));
}

/** The person has said it themselves. */
export function withoutOwed(desk: Desk, { address, owed }: Terminal, from: number): Desk {
  const place = (owed ?? []).findIndex((one) => one.from === from);
  return owed === undefined || place === -1 ? desk : change(desk, address, { owed: owed.toSpliced(place, 1) });
}

/** A turn begins with what was sent to it, and mostly has begun when that is known. A question that stood there is answered by it: nothing else is sent to one that asks. What is heard in the middle of a turn answers none: it may have begun by itself, and the question before it is still for the person. */
export const beginsWithIt = ({ reason, isInTurn = false }: Terminal, isInItsTurn = false): Partial<Terminal> => ({ isDone: false, isCalled: !isInTurn, ...(reason?.kind === 'asks' && !isInItsTurn ? { reason: null } : {}) });
/** Its program may bring the next one itself again. */
const byItself = ({ isByHand = false }: Terminal): Partial<Terminal> => (isByHand ? { isByHand: false } : {});

/** Its agent has heard `what` it was to be told. `isSent` when Gripterm has sent that to it, and `isInItsTurn` when that was in the middle of one. */
export function withTold(desk: Desk, terminal: Terminal, { what, isSent = false, isInItsTurn = false }: { readonly what: Telling; readonly isSent?: boolean; readonly isInItsTurn?: boolean }): Desk {
  const { address, mail = [], owed = [], stands } = terminal;
  return change(desk, address, {
    ...(what.mayGo === true && stands !== undefined ? { stands: withoutWish(stands) } : {}),
    ...byItself(terminal),
    owed: owed.filter((one) => one !== what.news),
    mail: mail.map((one) => (what.mail.includes(one) ? { ...one, isTold: true, told: (one.told ?? 0) + 1 } : one)),
    ...(isSent ? beginsWithIt(terminal, isInItsTurn) : {}),
  });
}

/** Whoever has opened it has heard that no answer comes. If they have wanted it closed when its work is done, nothing holds it any more. */
const heardNone = ({ closes, closedBy }: Terminal): Partial<Terminal> => ({ saidStop: true, ...(closes === 'done' && closedBy !== undefined ? { closes: 'answered' } : {}) });

/** Its agent has heard from Gripterm at once what came of the terminal with this number, or that it will not come so far. Nobody has to say so later. */
export function withHeard(desk: Desk, terminal: Terminal, from: number): Desk {
  const after = withoutOwed(desk, terminal, from);
  const other = everybody(desk).find(({ address }) => address.number === from);
  return after === desk && other !== undefined ? withChange(desk, other.address, heardNone(other)) : after;
}

/** Nobody waits any more for those the terminal with this number has opened, and neither side has anything to say to the other. */
export function withoutWaiting(desk: Desk, number: number): Desk {
  const forgets = (one: Terminal): Terminal => (one.origin?.by === 'agent' && one.origin.number === number ? { ...one, expects: null, isApart: true } : one);
  return { ...desk, terminals: desk.terminals.map(forgets), ...(desk.leaving === undefined ? {} : { leaving: desk.leaving.map((left) => ({ ...left, terminal: forgets(left.terminal) })) }) };
}

/** Those that look as if they had stopped without the answer somebody waits for. For a moment one looks so whenever somebody has only just sent it something. */
export const inVain = (desk: Desk): readonly Address[] => desk.terminals.filter((terminal) => isWaitedFor(terminal) && hasStopped(everybody(desk), terminal)).map(({ address }) => address);

/** This one has looked so for long enough. Whoever waits for it is told, once. */
export function withStop(desk: Desk, terminal: Terminal): Desk {
  return isWaitedFor(terminal) && hasStopped(everybody(desk), terminal) ? withOwed(change(desk, terminal.address, heardNone(terminal)), terminal, null) : desk;
}

/** The desk after something was closed. From those who are gone for good no answer comes any more. */
export function withGone(before: Desk, after: Desk): Desk {
  const isThere = ({ address }: Terminal): boolean => everybody(after).some((one) => sameAddress(one.address, address));
  return everybody(before).filter((one) => isWaitedFor(one) && !isThere(one)).reduce((desk, one) => withOwed(desk, one, null), after);
}
