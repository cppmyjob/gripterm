import type { Author, Deed } from '../command/command';
import { type Desk, change, holderOf, sameConversation } from '../desk/desk';
import { isUnder } from '../desk/groups';
import { findLeaving } from '../desk/leaving';
import { NOT_FROM_THERE, bringBack, leadTo, mayStart, start } from '../desk/open';
import { nameFor } from '../desk/names';
import { NOT_HERE, type Now, type Outcome, done, refused } from '../desk/outcome';
import type { Terminal } from '../terminal/terminal';
import type { ClosedCard, Step } from './board';
import { asTheirs, boardOf, closedWith, inOrder, standsNowhere, withBoard, withoutClosed } from './cards';
import { trailFrom } from './trail';
import { withEach } from './went';

/** The same step, with the number its terminal has now. The closed card is that terminal from now on, so nobody gets it back beside it. */
function renumbered(step: Step, was: number, is: number): Step {
  const now = (number: number): number => (number === was ? is : number);
  const one = withEach(step, (went) => ({ ...went, number: now(went.number) }));
  switch (one.kind) {
    case 'card': return { ...one, below: one.below.map(now), closed: one.own.number === is ? null : one.closed };
    case 'closing': return { ...one, numbers: one.numbers.map(now) };
    case 'drop-done':
    case 'put-down': return one;
    case 'workflow': return { ...one, off: one.off.map((off) => ({ ...off, below: off.below.map(now) })) };
  }
}

/** This terminal has the card of the closed one from now on: it stands where that stood, or where it was opened, and waits for the same ones. */
export function takenOver(desk: Desk, card: ClosedCard, { address }: Terminal, stands = card.stands): Desk {
  const [was, is] = [card.address.number, address.number];
  const order = inOrder(desk).filter((number) => number !== is).map((number) => (number === was ? is : number));
  const after = withoutClosed(change(desk, address, { stands }), was);
  // Nobody takes back that it was put down for later when somebody has begun with it.
  const steps = boardOf(after).steps.filter((step) => step.kind !== 'put-down' || step.after.address.number !== was);
  return withBoard(after, { order, steps: steps.map((step) => renumbered(step, was, is)) });
}

/** As it was closed: with its name, its model and what the person has noted. In a fresh conversation somebody has said something too, before that one. */
function again({ name, written, agent, folder, conversation, works, note = null }: ClosedCard, { machine, nextNumber, terminals }: Desk, { fresh, now }: { readonly fresh: boolean; readonly now: number }): Terminal {
  return {
    address: { machine: machine.id, number: nextNumber }, name: nameFor(name, folder, terminals.map((one) => one.name)), agent, folder, state: { kind: 'starting' }, since: now,
    conversation: fresh || conversation === null ? null : { id: conversation.id }, ...(written ? { written: { ...written, conversation: fresh ? null : written.conversation } } : {}), ...(works === undefined ? {} : { works }), ...(note === null ? {} : { note }),
  };
}

const withLost = (desk: Desk, card: ClosedCard): Desk => withBoard(desk, { closed: boardOf(desk).closed.map((one) => (one === card ? { ...one, isLost: true } : one)) });

/** A program begins there, and the terminal has the card. */
function begun(desk: Desk, card: ClosedCard, how: Parameters<typeof again>[2]): Outcome {
  const one = again(card, desk, how);
  const outcome = start(desk, one);
  return outcome.kind === 'refused' ? outcome : { ...outcome, desk: takenOver(outcome.desk, card, one) };
}

/** In its conversation. One that is only just closing is back as it was, and whoever has that conversation open already is where the person is led to. */
function inTheSame(desk: Desk, card: ClosedCard, { now, isLost = false }: Now): Outcome {
  const { address, agent, name, conversation } = card;
  const left = findLeaving(desk, address);
  if (left !== undefined && left.isOver !== true) return bringBack(desk, address);
  const there = conversation === null ? undefined : holderOf(desk, agent, conversation.id);
  if (there !== undefined) return leadTo(desk, there, '');
  if (!isLost && conversation !== null) return begun(desk, card, { fresh: false, now });
  return { ...done(withLost(desk, card)), but: `The conversation of "${name}" is not there any more: its agent has thrown it away.` };
}

/** The person goes on with a closed terminal: in its conversation, or in a fresh one in the same folder. */
export function goOn(desk: Desk, by: Author, { terminal, fresh }: Omit<Extract<Deed, { kind: 'go-on' }>, 'kind'>, now: Now): Outcome {
  if (!mayStart(by)) return refused(NOT_FROM_THERE);
  const card = terminal.machine === desk.machine.id ? closedWith(desk, terminal.number) : undefined;
  if (card === undefined) return refused(NOT_HERE);
  if (!now.agents.includes(card.agent)) return refused(`This program does not know the agent "${card.agent}".`);
  return fresh ? begun(desk, card, { fresh, now: now.now }) : inTheSame(desk, card, now);
}

/** It has come to another conversation, or has only just been opened with one. */
function hasCome(before: Desk, { address, conversation }: Terminal): boolean {
  const was = before.terminals.find((one) => one.address.number === address.number)?.conversation ?? null;
  return conversation !== null && (was === null || !sameConversation(was.id, conversation.id));
}

/** The card of this conversation. When there are several it is the one that was closed the last. */
function cardOf(desk: Desk, { agent, conversation }: Terminal): ClosedCard | undefined {
  const all = boardOf(desk).closed.filter((one) => one.agent === agent && one.conversation !== null && conversation !== null && sameConversation(one.conversation.id, conversation.id));
  return all.toSorted((one, other) => other.closedAt - one.closedAt)[0];
}

/** Whoever comes to the conversation of a closed card by another way, and has no place of its own, has that card from now on. The others leave it where it is, and it leads to them. */
export function withRevived(before: Desk, after: Desk): Desk {
  if (boardOf(after).closed.length === 0 || before.terminals === after.terminals) return after;
  return after.terminals.filter((one) => hasCome(before, one) && standsNowhere(one) && !isUnder(after.terminals, one)).reduce((desk, one) => {
    const card = cardOf(desk, one);
    return card === undefined ? desk : takenOver(desk, card, one);
  }, after);
}

/** An earlier conversation goes on in this new terminal, and at the stage that was named with it: its card goes there, with all that lies behind it. */
function goesAlong(desk: Desk, opened: Terminal, now: number): Desk {
  const [card, at] = [cardOf(desk, opened), opened.stands?.at ?? null];
  if (card === undefined || at === null) return desk;
  const there = { ...asTheirs(card.stands, at), at };
  return takenOver(desk, card, opened, { ...there, trail: trailFrom(boardOf(desk).lanes, card.stands, there, now) });
}
/** The person has opened something. Whoever was there already, or is back, stays where it stands. */
export function withItsCard({ nextNumber }: Desk, outcome: Outcome, now: number): Outcome {
  if (outcome.kind === 'refused') return outcome;
  const { desk } = outcome;
  const opened = desk.terminals.find(({ address }) => address.number === nextNumber);
  return opened === undefined || isUnder(desk.terminals, opened) ? outcome : { ...outcome, desk: goesAlong(desk, opened, now) };
}
