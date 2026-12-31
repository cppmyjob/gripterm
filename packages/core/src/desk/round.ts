import { type Address, keyOf, sameAddress } from '../terminal/address';
import { type Listed, needsThePerson } from '../terminal/reason';

/** Somebody in the list. `call` is something else with everything new that calls the person there; null when nothing does. */
interface Caller extends Listed {
  readonly address: Address;
  readonly call: string | null;
}

/** Where a person is, as far as they can be led back there. */
interface Spot {
  readonly terminal: Address;
  /** A file lies over it. */
  readonly isUnderFile: boolean;
  /** They look at the board, and this one lies below that. Left out when they do not. */
  readonly isOnBoard?: boolean;
}

/** The way of a person from one who calls them to the next, and back to where they were. */
export interface Round {
  readonly from: Spot;
  /** The calls they have been led to, or have had before their eyes. Each only once, answered or not: one that is left for later would not let them go on. */
  readonly met: readonly string[];
  /** Where the last step has led: to one who asks, to one with a mark, or back. */
  readonly last: 'asks' | 'back' | 'mark';
}

export type Step =
  | { readonly kind: 'led'; readonly to: Spot; readonly round: Round }
  /** There is nobody to go to. The one in front may ask something itself. */
  | { readonly kind: 'nobody'; readonly asksHere: boolean };

/** `isInSight`: nothing lies over the terminal, neither a file nor a form. */
interface Here extends Spot {
  readonly isInSight: boolean;
}

const callOf = ({ address, call }: Caller): string => `${keyOf(address)} ${call}`;
const isMarked = (terminal: Caller): boolean => terminal.call !== null && !needsThePerson(terminal);

/** They have gone somewhere else since the round began. */
const isElsewhere = (from: Spot, here: Spot): boolean => !sameAddress(from.terminal, here.terminal) || from.isUnderFile !== here.isUnderFile || (from.isOnBoard ?? false) !== (here.isOnBoard ?? false);

/** Where they were when the round began; null when they are there, or when that is gone. The board is there also when the terminal below it is not. */
function wayBack(terminals: readonly Caller[], here: Here, { from, last }: Round): Spot | null {
  if (last === 'back' || !isElsewhere(from, here)) return null;
  if (terminals.some(({ address }) => sameAddress(address, from.terminal))) return from;
  return from.isOnBoard === true ? { ...from, terminal: here.terminal } : null;
}

function onward(terminals: readonly Caller[], here: Here, round: Round): Step | null {
  const { from, met, last } = round;
  const at = terminals.findIndex(({ address }) => sameAddress(address, here.terminal));
  const inOrder = [...terminals.slice(at + 1), ...terminals.slice(0, at + 1)];
  const ledTo = (wants: (terminal: Caller) => boolean, how: Round['last'], among = inOrder): Step | null => {
    const next = among.find((terminal) => wants(terminal) && !met.includes(callOf(terminal)));
    return next === undefined ? null : { kind: 'led', to: { terminal: next.address, isUnderFile: false }, round: { from, met: [...met, callOf(next)], last: how } };
  };
  const to = wayBack(terminals, here, round);
  const back = to === null ? null : { kind: 'led', to, round: { ...round, last: 'back' } } as const;
  // The one in front comes first when something lies over it.
  return ledTo(needsThePerson, 'asks', here.isInSight ? inOrder : terminals.slice(at, at + 1).concat(inOrder)) ?? (last === 'asks' ? back : null) ?? ledTo(isMarked, 'mark') ?? back;
}

/**
 * One press of the key: where it leads, and the round after it. First to those who ask and
 * back to where the person was, then to those with a mark and back. Null begins a new one,
 * and so does the end of the one before.
 */
export function goRound(terminals: readonly Caller[], here: Here, round: Round | null): Step {
  const { terminal, isUnderFile, isOnBoard = false, isInSight } = here;
  const inFront = terminals.find(({ address }) => sameAddress(address, terminal));
  const seen = isInSight && inFront !== undefined && inFront.call !== null ? [callOf(inFront)] : [];
  const goesOn = round === null ? null : onward(terminals, here, { ...round, met: [...new Set([...round.met, ...seen])] });
  return goesOn ?? onward(terminals, here, { from: { terminal, isUnderFile, ...(isOnBoard ? { isOnBoard } : {}) }, met: seen, last: 'back' }) ?? { kind: 'nobody', asksHere: inFront !== undefined && needsThePerson(inFront) };
}
