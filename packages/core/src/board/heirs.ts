import type { Desk } from '../desk/desk';
import { groupOf, isUnder } from '../desk/groups';
import type { Terminal } from '../terminal/terminal';
import type { Standing } from './board';
import { standsNowhere } from './turn';

const isIn = ({ terminals }: Desk, { address }: Terminal): boolean => terminals.some((one) => one.address.number === address.number);

/** Where the one stood that was above it and is gone, or where it works itself; null when nobody was, or when that one stood nowhere. */
function leftTo(before: Desk, after: Desk, terminal: Terminal): Standing | null {
  if (!isUnder(before.terminals, terminal) || isUnder(after.terminals, terminal)) return null;
  if (terminal.stands?.leads !== undefined) return { ...terminal.stands, isLent: true };
  const at = groupOf(before.terminals, terminal)[0]?.stands?.at ?? null;
  return at === null ? null : { at, isLent: true };
}

/** It has no card of its own any more. Where it works there is as it was said. */
const backBelow = ({ at, leads }: Standing): Standing => (leads === undefined ? { at: null } : { at, leads });

/** Whoever was below a closed one and is the first now goes on with that work, so its card stands there too. When the one above is back it has none of its own any more. */
export function withHeirs(before: Desk, after: Desk): Desk {
  if (before.terminals.length === after.terminals.length || !after.terminals.some((one) => one.group !== undefined)) return after;
  const terminals = after.terminals.map((one) => {
    if (!isIn(before, one)) return one;
    if (one.stands?.isLent === true && isUnder(after.terminals, one)) return { ...one, stands: backBelow(one.stands) };
    const stands = standsNowhere(one) || one.stands?.leads !== undefined ? leftTo(before, after, one) : null;
    return stands === null ? one : { ...one, stands };
  });
  return terminals.every((one, place) => one === after.terminals[place]) ? after : { ...after, terminals };
}
