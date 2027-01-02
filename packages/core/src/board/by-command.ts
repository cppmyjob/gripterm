import type { Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { groupOf, isUnder } from '../desk/groups';
import { withChange } from '../desk/leaving';
import { NOT_HERE, type Outcome, done, refused } from '../desk/outcome';
import { withoutWords } from '../desk/to-send';
import type { Address } from '../terminal/address';
import type { Terminal } from '../terminal/terminal';
import type { Spot } from './board';
import { asTheirs, boardOf, isSameSpot, onBoard, terminalWith, withoutOffer, withoutWish } from './cards';
import { moved, placePart, withoutItsWords } from './move';
import { commandOf, isSameCommand } from './stages';
import { asTold, withCardStep } from './steps';
import { isSameName } from './workflow';

/** The one stage whose words begin with this command: in the workflow where the work stands, or on the whole board when it stands in none. Null when there is none, or when nobody can say which. */
function spotOf(desk: Desk, at: Spot | null, command: string): Spot | null {
  const lanes = boardOf(desk).lanes.filter(({ id }) => at === null || isSameName(id, at.workflow));
  const all = lanes.flatMap(({ id, workflow }) => (workflow?.stages ?? []).filter(({ say }) => isSameCommand(commandOf(say), command)).map((stage) => ({ workflow: id, stage: stage.id })));
  const [first = null] = all;
  return all.length === 1 ? first : null;
}

/** Where the command of this one leads. Below another terminal it has a part in the work of that, and begins none of its own. */
function aimOf(desk: Desk, terminal: Terminal, command: string): Spot | null {
  const isPart = isUnder(desk.terminals, terminal);
  const at = (isPart ? groupOf(desk.terminals, terminal)[0] : terminal)?.stands?.at ?? null;
  return isPart && at === null ? null : spotOf(desk, at, command);
}

/** What waits for that agent says the same, and it has heard it now. */
function withoutTheSame(desk: Desk, terminal: Terminal, command: string): Desk {
  const { toSend, address } = terminal;
  return toSend && toSend.isLeaving !== true && isSameCommand(commandOf(toSend.text), command) ? withChange(desk, address, withoutWords(terminal)) : desk;
}

/** The card goes there as if they had carried it, and what the stage before has for the agent goes no more. What this one has is said with that, and whatever the agent has asked for before they have answered so. */
function withCardAt(desk: Desk, { number }: Address, at: Spot): Desk {
  const card = onBoard(desk, number);
  if (card === null || isSameSpot(card.stands, { at })) return withoutOffer(desk, number);
  const stands = withoutWish(asTheirs(card.stands, at));
  return withCardStep(desk, withoutItsWords(moved(desk, number, card, stands), number, card, stands), number, stands);
}

/** One that stands below another is a part of the work there, and has only a line of its own. */
function withPartAt(desk: Desk, terminal: Address, at: Spot): Desk {
  const outcome = placePart(desk, { terminal, at });
  return outcome.kind === 'done' ? outcome.desk : desk;
}

/**
 * The person has given the agent of this terminal a command, and its card goes to the stage that is
 * for it: that is a step of theirs, whoever moves the cards there otherwise.
 */
export function byCommand(desk: Desk, { terminal: address, command, isFirst }: Omit<Extract<Deed, { kind: 'by-command' }>, 'kind'>, now: number): Outcome {
  const terminal = terminalWith(desk, address.number);
  if (terminal === undefined) return refused(NOT_HERE);
  // Of one that an agent has opened, that one has said what it is to begin with.
  if (isFirst && terminal.origin?.by === 'agent') return done(desk);
  const said = withoutTheSame(desk, terminal, command);
  const at = aimOf(desk, terminal, command);
  if (at === null) return done(said);
  const there = (isUnder(desk.terminals, terminal) ? withPartAt : withCardAt)(said, address, at);
  return done(boardOf(there).steps === boardOf(said).steps ? there : asTold(there, { command, at: now }));
}
