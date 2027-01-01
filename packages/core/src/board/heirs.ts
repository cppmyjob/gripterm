import type { Desk } from '../desk/desk';
import { groupOf, isUnder } from '../desk/groups';
import type { Terminal } from '../terminal/terminal';
import { type Spot, type Standing, findSpot } from './board';
import { asLine, boardOf, isOfALine } from './cards';
import { isAtWork } from './parts';
import { standsNowhere } from './turn';
import { isSameName } from './workflow';

const isIn = ({ terminals }: Desk, { address }: Terminal): boolean => terminals.some((one) => one.address.number === address.number);

/** Its own stage while it works there, when that is one of the same work and still on the board, and else that of the one above it. Its own one it has again when that is back. */
function placeFor(desk: Desk, own: Spot | null, above: Spot | null, isWorking: boolean): Pick<Standing, 'at' | 'own'> {
  if (own === null) return { at: above };
  const isOfThis = above !== null && isSameName(own.workflow, above.workflow) && findSpot(boardOf(desk).lanes, own) !== null;
  return isWorking && isOfThis ? { at: own } : { at: above, own };
}
/** Where its line stood: at the stage where it works itself, or in the card of the one that was above it and is gone. Null when nobody was, or when neither of them stood anywhere. */
function leftTo(before: Desk, after: Desk, terminal: Terminal): Standing | null {
  if (!isUnder(before.terminals, terminal) || isUnder(after.terminals, terminal)) return null;
  const { at, leads } = terminal.stands ?? { at: null };
  const above = groupOf(before.terminals, terminal)[0]?.stands?.at ?? null;
  if (at === null && above === null) return null;
  return { ...placeFor(after, at, above, isAtWork(before.terminals, terminal)), ...(leads === undefined ? {} : { leads }), isLent: true };
}

/** Whoever was below a closed one and is the first now goes on with that work, so its card stands there too. When the one above is back it has none of its own any more. */
export function withHeirs(before: Desk, after: Desk): Desk {
  if (before.terminals.length === after.terminals.length || !after.terminals.some((one) => one.group !== undefined)) return after;
  const terminals = after.terminals.map((one) => {
    if (isUnder(after.terminals, one)) return one.stands === undefined || isOfALine(one.stands) ? one : { ...one, stands: asLine(one.stands) };
    const stands = isIn(before, one) && (standsNowhere(one) || one.stands?.leads !== undefined) ? leftTo(before, after, one) : null;
    return stands === null ? one : { ...one, stands };
  });
  return terminals.every((one, place) => one === after.terminals[place]) ? after : { ...after, terminals };
}
