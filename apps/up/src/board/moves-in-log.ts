import { type Desk, type Lane, type Spot, type Terminal, boardOf, findSpot, groupOf, isUnder } from '@gripterm/core';

/** Somebody who stands on the board, and who has put them there. */
interface Placed {
  readonly number: number;
  readonly name: string;
  readonly at: Spot | null;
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
  ...desk.terminals.map((terminal) => ({ number: terminal.address.number, name: terminal.name, at: terminal.stands?.at ?? null, by: byWhom(desk, terminal) })),
  ...boardOf(desk).closed.map(({ address, name, stands }) => ({ number: address.number, name, at: stands.at, by: 'by the person' })),
];

/** What workflows and stages are called is not for a log. They have numbers: the files in their order, and the stages as they stand there. */
function inNumbers(lanes: readonly Lane[], at: Spot | null): string {
  const found = findSpot(lanes, at);
  return found === null ? 'in no workflow' : `workflow ${lanes.findIndex(({ id }) => id === found.at.workflow) + 1}, stage ${found.workflow.stages.indexOf(found.stage) + 1}`;
}

const placeOf = ({ at }: Placed): string => (at === null ? '' : `${at.workflow}/${at.stage}`);
const placesOf = (placed: readonly Placed[]): ReadonlyMap<number, string> => new Map(placed.map((one) => [one.number, placeOf(one)]));

/** Tells who has come to another stage since the last time, or since the program has begun with this desk, and who has moved them. */
export function moves(first: Desk): (desk: Desk) => readonly string[] {
  let before = placesOf(placedOn(first));
  return (desk) => {
    const placed = placedOn(desk);
    const known = before;
    before = placesOf(placed);
    return placed.filter((one) => (known.get(one.number) ?? '') !== placeOf(one)).map(({ number, name, at, by }) => `terminal ${number} "${name}": ${inNumbers(boardOf(desk).lanes, at)}, ${by}`);
  };
}
