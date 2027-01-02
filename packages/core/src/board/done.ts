import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { NOT_HERE, type Now, type Outcome, done, refused } from '../desk/outcome';
import type { Address } from '../terminal/address';
import { type ClosedCard, type Done, type StageTime, findSpot } from './board';
import { boardOf, closedWith, terminalWith, withBoard, withoutClosed } from './cards';
import { goOn } from './go-on';
import { withCardStep, withDropStep, withoutStepOf } from './steps';
import { PASSES_WITHIN_MS, spentBy } from './trail';

const numberOf = ({ card }: Done): number => card.address.number;
const withDone = (desk: Desk, all: readonly Done[]): Desk => withBoard(desk, { done: all });
const without = (desk: Desk, entry: Done): Desk => withDone(desk, boardOf(desk).done.filter((one) => one !== entry));
const entryOf = (desk: Desk, { machine, number }: Address): Done | undefined => (machine === desk.machine.id ? boardOf(desk).done.find((one) => numberOf(one) === number) : undefined);

/** Whoever is on the board is not done: the step was taken back, its terminal has come back, or its conversation goes on. */
export function withoutThoseBack(desk: Desk): Desk {
  const { done: all, closed } = boardOf(desk);
  const there = new Set([...desk.terminals, ...closed].map(({ address }) => address.number));
  const left = all.filter((one) => !there.has(numberOf(one)));
  return left.length === all.length ? desk : withDone(desk, left);
}

/** These were read from the disk. Nobody who comes gets the number of one of them, also when the list of terminals was lost and begins anew: it would take that one out of here. */
export function withDoneBefore(desk: Desk, read: readonly Done[]): Desk {
  const { done: all } = boardOf(desk);
  const known = new Set(all.map(numberOf));
  const more = read.filter((one) => !known.has(numberOf(one)));
  if (more.length === 0) return desk;
  const nextNumber = more.reduce((next, one) => Math.max(next, numberOf(one) + 1), desk.nextNumber);
  return withoutThoseBack(withDone({ ...desk, nextNumber }, [...more, ...all]));
}

/** How long it was where. It was under way until its terminal was closed, or until the person has done something with its card after that: how long that has waited for them to call it done is no part of it. */
function stagesOf(desk: Desk, { stands, closedAt, lastAt = closedAt }: ClosedCard): readonly StageTime[] {
  const { lanes } = boardOf(desk);
  const nameOf = (stage: string): string => (stands.at === null ? null : findSpot(lanes, { ...stands.at, stage }))?.stage.name ?? stage;
  return spentBy(lanes, stands, lastAt).filter(({ ms }) => ms >= PASSES_WITHIN_MS).map(({ stage, ms, times }) => ({ name: nameOf(stage), ms, times }));
}

/** The work of a closed terminal is done. Its card goes from the board, and stands in the list of its workflow from now on. */
export function callDone(desk: Desk, terminal: Address, now: number): Outcome {
  const { machine, number } = terminal;
  const card = machine === desk.machine.id ? closedWith(desk, number) : undefined;
  if (card === undefined) return refused(terminalWith(desk, number) === undefined ? NOT_HERE : 'Its terminal is open. Close it first.');
  if (card.later !== undefined) return refused('Nobody has begun with it yet. Take it off the board when there is nothing to do.');
  if (findSpot(boardOf(desk).lanes, card.stands.at) === null) return refused('It stands at no stage, so there is no list it could go to. Take it off the board.');
  const after = withDone(withoutClosed(desk, number), [...boardOf(desk).done, { card, at: now, stages: stagesOf(desk, card) }]);
  return done(withCardStep(desk, after, number, card.stands));
}

/** It is not done after all. Its card is on the board again, where it was, and its conversation goes on. When its agent does not have that any more the person can begin anew from there. */
export function openAgain(desk: Desk, by: Author, { terminal }: Omit<Extract<Deed, { kind: 'open-again' }>, 'kind'>, now: Now): Outcome {
  const entry = entryOf(desk, terminal);
  if (entry === undefined) return refused('It is not in the list any more.');
  const there = withBoard(without(desk, entry), { closed: [...boardOf(desk).closed, entry.card] });
  return goOn(withoutStepOf(there, terminal.number), by, { terminal, fresh: false }, now);
}

/** The person wants to keep nothing of it. */
export function dropDone(desk: Desk, terminal: Address): Outcome {
  const entry = entryOf(desk, terminal);
  return done(entry === undefined ? desk : withDropStep(without(desk, entry), entry));
}
