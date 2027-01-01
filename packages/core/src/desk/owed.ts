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

/** Its agent gives one of the answers somebody waits for. When they have written to it since, and it has not read that yet, they wait for one more. */
export function answer(desk: Desk, terminal: Terminal, word: string): Outcome {
  const { address, expects = null, mail = [], origin, closes = null } = terminal;
  if (expects === null) return refused('Nobody waits for an answer of this terminal, or it was given already.');
  const meant = oneOfThem(expects, word);
  if (meant === undefined) return refused(`Nobody waits for that. One of these is expected: ${expects.join(', ')}. When none of them fits, give none.`);
  const isAsked = mail.some(({ from }) => origin?.by === 'agent' && from === origin.number);
  return done(withOwed(change(desk, address, isAsked ? { saidStop: false } : { expects: null, ...(closes === null ? {} : { closes: 'answered' }) }), terminal, meant));
}

/** The person has said it themselves. */
export function withoutOwed(desk: Desk, { address, owed }: Terminal, from: number): Desk {
  const place = (owed ?? []).findIndex((one) => one.from === from);
  return owed === undefined || place === -1 ? desk : change(desk, address, { owed: owed.toSpliced(place, 1) });
}

/** Its agent has heard `what` it was to be told. When Gripterm has sent that to it a turn begins. A question that stood there is answered by it: nothing else is sent to one that asks. */
export function withTold(desk: Desk, { address, mail = [], owed = [], stands, reason, isInTurn = false }: Terminal, { what, isSent = false }: { readonly what: Telling; readonly isSent?: boolean }): Desk {
  return change(desk, address, {
    ...(what.mayGo === true && stands !== undefined ? { stands: withoutWish(stands) } : {}),
    owed: owed.filter((one) => one !== what.news),
    mail: mail.map((one) => (what.mail.includes(one) ? { ...one, isTold: true, told: (one.told ?? 0) + 1 } : one)),
    ...(isSent ? { isDone: false, isCalled: !isInTurn, ...(reason?.kind === 'asks' ? { reason: null } : {}) } : {}),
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
