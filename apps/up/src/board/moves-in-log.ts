import { type Desk, type Lane, type Spot, type Terminal, boardOf, findSpot, groupOf, isSameSpot, isUnder } from '@gripterm/core';

/** Somebody who stands on the board, and who has put them there. */
interface Placed {
  readonly number: number;
  readonly name: string;
  readonly at: Spot | null;
  readonly isLent: boolean;
  /** When it has moved just now. */
  readonly by: string;
}

/** One that works for another stands there for that one, whoever has said so. */
function byWhom(desk: Desk, terminal: Terminal): string {
  const { movedFrom = null, hasFollowed = false } = terminal;
  if (isUnder(desk.terminals, terminal)) return `for terminal ${groupOf(desk.terminals, terminal)[0]?.address.number}`;
  if (movedFrom === null) return 'by the person';
  return hasFollowed ? 'after its agents' : 'by its agent';
}

const placedOn = (desk: Desk): readonly Placed[] => [
  ...desk.terminals.map((terminal) => ({ number: terminal.address.number, name: terminal.name, at: terminal.stands?.at ?? null, isLent: terminal.stands?.isLent === true, by: byWhom(desk, terminal) })),
  ...boardOf(desk).closed.map(({ address, name, stands }) => ({ number: address.number, name, at: stands.at, isLent: false, by: 'by the person' })),
];

/** What workflows and stages are called is not for a log. They have numbers: the files in their order, and the stages as they stand there. */
function inNumbers(lanes: readonly Lane[], at: Spot | null): string {
  const found = findSpot(lanes, at);
  return found === null ? 'in no workflow' : `workflow ${lanes.findIndex(({ id }) => id === found.at.workflow) + 1}, stage ${found.workflow.stages.indexOf(found.stage) + 1}`;
}

/** One that stands below another, and nobody says any more where it works: its line is in the card of that. */
const isPartOfNothing = (desk: Desk, { number, at }: Placed): boolean => at === null && desk.terminals.some((one) => one.address.number === number && isUnder(desk.terminals, one));
const isSamePlace = (one: Placed | undefined, other: Placed): boolean => isSameSpot({ at: one?.at ?? null }, other);
const byNumber = (placed: readonly Placed[]): ReadonlyMap<number, Placed> => new Map(placed.map((one) => [one.number, one]));

/** Tells who has come to another stage since the last time, or since the program has begun with this desk, and who has moved them. */
export function moves(first: Desk): (desk: Desk) => readonly string[] {
  let known = byNumber(placedOn(first));
  return (desk) => {
    const placed = placedOn(desk);
    const before = known;
    // Whoever has gone may come back, and has not moved then.
    known = new Map([...before, ...byNumber(placed)]);
    const moved = placed.filter((one) => !isSamePlace(before.get(one.number), one) && !isPartOfNothing(desk, one));
    return moved.map(({ number, name, at, isLent, by }) => `terminal ${number} "${name}": ${inNumbers(boardOf(desk).lanes, at)}, ${isLent && before.get(number)?.isLent !== true ? 'in the place of a closed one' : by}`);
  };
}
