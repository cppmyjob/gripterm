import type { Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { NOT_HERE, type Outcome, done, refused } from '../desk/outcome';
import type { Address } from '../terminal/address';
import { type Found, type Spot, type Standing, findSpot } from './board';
import { type OnBoard, boardOf, isDoneAt, isSameSpot, onBoard, withPlaceBefore, withStanding, withoutClosed } from './cards';
import { withCardStep } from './steps';

/** The card of this terminal, when that is one of this machine. */
const cardAt = (desk: Desk, { machine, number }: Address): OnBoard | null => (machine === desk.machine.id ? onBoard(desk, number) : null);

function whyNotThere({ closed }: OnBoard, wanted: Spot | null, found: Found | null): string | null {
  if (wanted !== null && found === null) return 'This stage is not there any more.';
  return wanted === null && closed !== null ? 'Its terminal is closed. Take the card off the board, or go on with it first.' : null;
}

/** A closed one goes when its work is done there. */
function moved(desk: Desk, number: number, { stands: was, closed }: OnBoard, stands: Standing): Desk {
  if (isSameSpot(was, stands)) return desk;
  const there = withStanding(desk, number, stands);
  return closed !== null && isDoneAt(desk, stands) ? withoutClosed(there, number) : there;
}

/** Among the others it goes before that one, or to the end. It stays where it is when nobody has said so, and before itself it stands already. */
function amongOthers(desk: Desk, number: number, before: Address | null | undefined): Desk {
  if (before === undefined || before?.number === number) return desk;
  return withPlaceBefore(desk, number, before === null ? [] : [before.number]);
}

/** The person puts a card at a stage, or in no workflow, and before another one when they say so. */
export function place(desk: Desk, { terminal, at: wanted, before }: Pick<Extract<Deed, { kind: 'place' }>, 'at' | 'before' | 'terminal'>): Outcome {
  const card = cardAt(desk, terminal);
  if (card === null) return refused(NOT_HERE);
  const found = findSpot(boardOf(desk).lanes, wanted);
  const why = whyNotThere(card, wanted, found);
  if (why !== null) return refused(why);
  const [{ number }, stands] = [terminal, { ...card.stands, at: found?.at ?? null }];
  return done(withCardStep(desk, amongOthers(moved(desk, number, card, stands), number, before), number, stands));
}

/** Only one that is closed: a terminal in the list is on the board too. Its conversation stays with its agent. */
export function takeOff(desk: Desk, terminal: Address): Outcome {
  const card = cardAt(desk, terminal);
  if (card === null) return refused(NOT_HERE);
  if (card.closed === null) return refused('Its terminal is open, so it stays on the board.');
  return done(withCardStep(desk, withoutClosed(desk, terminal.number), terminal.number, card.stands));
}
