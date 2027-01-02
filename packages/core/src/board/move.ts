import type { Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { groupOf, isUnder } from '../desk/groups';
import { withChange } from '../desk/leaving';
import { NOT_HERE, type Outcome, done, refused } from '../desk/outcome';
import { withoutWords } from '../desk/to-send';
import { withPart } from '../desk/took-part';
import type { Address } from '../terminal/address';
import { type Found, type Spot, type Standing, findSpot } from './board';
import { type OnBoard, asTheirs, boardOf, isSameSpot, isSameStanding, onBoard, terminalWith, withLastWord, withPlaceBefore, withStanding, withTheirPlace, withoutClosed } from './cards';
import { withCardStep } from './steps';
import { asWho, handedTo, notWaitingFor, waitingFor } from './turn';
import { asAllowed, isAskedFor } from './wish';
import { isSameName } from './workflow';

/** The card of this terminal, when that is one of this machine. */
const cardAt = (desk: Desk, { machine, number }: Address): OnBoard | null => (machine === desk.machine.id ? onBoard(desk, number) : null);

/** A closed one is in no workflow only when it was closed there. What is for later can lie anywhere. */
function whyNotThere({ closed, stands }: OnBoard, wanted: Spot | null, found: Found | null): string | null {
  if (wanted !== null && found === null) return 'This stage is not there any more.';
  return wanted === null && closed !== null && closed.later === undefined && stands.at !== null ? 'Its terminal is closed. Take the card off the board, or go on with it first.' : null;
}

/** It was put there by the person, so they have a use for its terminal: that does not close by itself any more. */
function withTheirs(desk: Desk, number: number): Desk {
  const terminal = terminalWith(desk, number);
  if (terminal === undefined) return desk;
  const difference = { ...((terminal.closes ?? null) === null ? {} : { closes: null }), ...withPart(terminal) };
  return Object.keys(difference).length === 0 ? desk : withChange(desk, terminal.address, difference);
}

export function moved(desk: Desk, number: number, { stands: before }: OnBoard, stands: Standing): Desk {
  const said = isSameSpot(before, stands) ? desk : withLastWord(desk, number);
  return withTheirs(withTheirPlace(said, number, stands), number);
}

/** Among the others it goes before that one, or to the end. It stays where it is when nobody has said so, and before itself it stands already. */
function amongOthers(desk: Desk, number: number, before: Address | null | undefined): Desk {
  if (before === undefined || before?.number === number) return desk;
  return withPlaceBefore(desk, number, before === null ? [] : [before.number]);
}

/** Whoever takes part where the card stands. */
const peopleAt = (desk: Desk, at: Spot | null): readonly string[] => findSpot(boardOf(desk).lanes, at)?.workflow.people ?? [];

/** With a stage come its words, when it is another one and nobody else has the turn there. Nothing but that offers them. Whoever has asked to go there knows what to do. */
function offering(before: Standing, stands: Standing, found: Found | null): Standing {
  const isOffered = isSameSpot(before, stands) ? before.offers === true : (found?.stage.say ?? '') !== '';
  return isOffered && stands.awaits === undefined && stands.mayGo === undefined ? { ...stands, offers: true } : stands;
}

type Placing = Omit<Extract<Deed, { kind: 'place' }>, 'kind'>;
/** Where a card stands when it was put there, or why it cannot be. */
function standing(desk: Desk, card: OnBoard, { at: wanted, who }: Placing, now: number): { readonly stands: Standing } | { readonly refused: string } {
  const found = findSpot(boardOf(desk).lanes, wanted);
  const why = whyNotThere(card, wanted, found);
  if (why !== null) return { refused: why };
  const named = typeof who === 'string' ? asWho(who, found?.workflow.people ?? []) : { who: null };
  if ('refused' in named) return named;
  const there = asTheirs(card.stands, found?.at ?? null);
  const stands = who === undefined ? there : handedTo(there, named.who, now);
  return { stands: isAskedFor(card.stands, found) ? asAllowed(stands, card.stands, who, now) : offering(card.stands, stands, found) };
}

/** The person says at which stage one works that stands below another: its line stands there from now on, and its terminal does not hear of it. Said once more of the stage where it is that gives it the last word again. */
export function placePart(desk: Desk, { terminal: { number }, at }: Pick<Placing, 'at' | 'terminal'>): Outcome {
  const found = findSpot(boardOf(desk).lanes, at);
  if (at !== null && found === null) return refused('This stage is not there any more.');
  const stands: Standing = found === null ? { at: null } : { at: found.at, leads: true, isSaid: true };
  const was = onBoard(desk, number)?.stands ?? { at: null };
  const isKnown = isSameStanding(was, stands) && was.leads === stands.leads && was.isSaid === stands.isSaid;
  return done(isKnown ? desk : withCardStep(desk, withStanding(desk, number, stands), number, stands));
}

/** The person has put it at another stage, so its agent is not to hear the words of the one before. */
export function withoutItsWords(desk: Desk, number: number, { stands }: OnBoard, now: Standing): Desk {
  const terminal = isSameSpot(stands, now) ? undefined : terminalWith(desk, number);
  return terminal?.toSend?.of === 'stage' ? withChange(desk, terminal.address, withoutWords(terminal)) : desk;
}

/** The person puts a card at a stage, or in no workflow, before another one and with somebody else when they say so. */
export function place(desk: Desk, deed: Placing, now: number): Outcome {
  const { terminal, terminal: { number }, before } = deed;
  const card = cardAt(desk, terminal);
  if (card === null) return refused(NOT_HERE);
  const live = terminalWith(desk, number);
  if (live !== undefined && isUnder(desk.terminals, live)) return placePart(desk, deed);
  const there = standing(desk, card, deed, now);
  if ('refused' in there) return refused(there.refused);
  const { stands } = there;
  const after = isSameStanding(card.stands, stands) && card.stands.isLent === undefined ? desk : withoutItsWords(moved(desk, number, card, stands), number, card, stands);
  return done(withCardStep(desk, amongOthers(after, number, before), number, stands));
}

/** Whom the person waits for there. With one that stands below another terminal it is the card of that one: they are one piece of work. */
export function waitFor(desk: Desk, { terminal, who, isOver }: Omit<Extract<Deed, { kind: 'wait-for' }>, 'kind'>, now: number): Outcome {
  const one = terminal.machine === desk.machine.id ? terminalWith(desk, terminal.number) : undefined;
  const { machine, number } = one === undefined ? terminal : groupOf(desk.terminals, one)[0]?.address ?? terminal;
  const card = cardAt(desk, { machine, number });
  if (card === null) return refused(NOT_HERE);
  const named = asWho(who, peopleAt(desk, card.stands.at));
  if ('refused' in named) return refused(named.refused);
  const stands = isOver ? notWaitingFor(card.stands, named.who) : waitingFor(card.stands, named.who, now);
  return done(isOver && isSameStanding(card.stands, stands) ? desk : withCardStep(desk, moved(desk, number, card, stands), number, stands));
}

/** The person lets the agent there go on to this `stage`, or not yet. It may have thought better of it, and then they have to look again. */
export function letOn(desk: Desk, { terminal, stage, allowed }: Omit<Extract<Deed, { kind: 'let-on' }>, 'kind'>, now: number): Outcome {
  const card = cardAt(desk, terminal);
  if (card === null) return refused(NOT_HERE);
  const { wish, ...stands } = card.stands;
  if (wish === undefined || stands.at === null || !isSameName(wish.stage, stage)) return refused('Its agent does not ask for that any more. Have a look at its card.');
  if (allowed) return place(desk, { terminal, at: { ...stands.at, stage: wish.stage } }, now);
  return done(withCardStep(desk, moved(desk, terminal.number, card, stands), terminal.number, stands));
}

/** Its own agent has moved it, and the person wants it where it was. */
export function putBack(desk: Desk, terminal: Address): Outcome {
  const card = cardAt(desk, terminal);
  if (card === null) return refused(NOT_HERE);
  const from = terminalWith(desk, terminal.number)?.movedFrom ?? null;
  if (from !== null && from.at !== null && findSpot(boardOf(desk).lanes, from.at) === null) return refused('This stage is not there any more.');
  return done(from === null ? desk : withCardStep(desk, moved(desk, terminal.number, card, from), terminal.number, from));
}

/** Only one that is closed: a terminal in the list is on the board too. Its conversation stays with its agent. */
export function takeOff(desk: Desk, terminal: Address): Outcome {
  const card = cardAt(desk, terminal);
  if (card === null) return refused(NOT_HERE);
  if (card.closed === null) return refused('Its terminal is open, so it stays on the board.');
  return done(withCardStep(desk, withoutClosed(desk, terminal.number), terminal.number, card.stands));
}
