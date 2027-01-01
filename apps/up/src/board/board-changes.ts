import { type Desk, boardOf } from '@gripterm/core';

/** Says whether something about the board is not as it was the last time. A terminal changes with every breath of its agent, and its place seldom. */
export function boardChanges(): (desk: Desk) => boolean {
  let last: readonly unknown[] = [];
  return (desk) => {
    const now = [boardOf(desk), ...desk.terminals.flatMap(({ address, stands, movedFrom = null }) => [address.number, stands, movedFrom])];
    const isSame = now.length === last.length && now.every((one, place) => one === last[place]);
    last = now;
    return !isSame;
  };
}
