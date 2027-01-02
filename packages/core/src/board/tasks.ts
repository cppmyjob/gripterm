import { canBeTold } from '../agent/works';
import type { Author, Deed } from '../command/command';
import { asWords } from '../command/first-words';
import { type Desk, change } from '../desk/desk';
import { asName } from '../desk/names';
import { NOT_FROM_THERE, mayStart, open } from '../desk/open';
import { type Now, type Outcome, done, refused } from '../desk/outcome';
import { chosenAt } from '../desk/started-with';
import type { Address } from '../terminal/address';
import { type ClosedCard, type Standing, findSpot } from './board';
import { asTheirs, boardOf, closedWith, withBoard } from './cards';
import { takenOver } from './go-on';
import { withPutDown } from './steps';
import { saidOf } from './words';

type PuttingDown = Omit<Extract<Deed, { kind: 'put-down' }>, 'kind'>;

/** The piece of work with this number that nobody has begun yet. */
export function taskWith(desk: Desk, { machine, number }: Address): ClosedCard | undefined {
  const card = machine === desk.machine.id ? closedWith(desk, number) : undefined;
  return card?.later === undefined ? undefined : card;
}

/** What its agent is to hear first: the own words of the person, or else what the stage has for it where it stands now. */
export const firstWordsOf = (desk: Desk, { later, stands, name }: ClosedCard): string => later?.words ?? saidOf(findSpot(boardOf(desk).lanes, stands.at)?.stage.say ?? '', name);

const wordsIn = ({ words }: PuttingDown): { readonly words?: string } | { readonly refused: string } => (words === undefined ? {} : asWords(words));

/** Whether a terminal could be opened with that one day. Its folder is looked at only then. */
function whyNot({ name, agent, works }: PuttingDown, { agents }: Now): string | null {
  if (asName(name) === '') return 'Give it a name first.';
  if (!agents.includes(agent)) return `This program does not know the agent "${agent}".`;
  return works === undefined || canBeTold(works) ? null : 'This is no name of a model or an effort.';
}
/** And whether it can lie there. */
function whyNotHere(desk: Desk, { at, card }: PuttingDown): string | null {
  if (at !== undefined && findSpot(boardOf(desk).lanes, at) === null) return 'This stage is not there any more.';
  return card === undefined || taskWith(desk, card) !== undefined ? null : 'This card is not there any more: somebody has begun with it, or has taken it off the board.';
}

/** The card that lies there then: the one from before, or a new one. */
function cardFor(desk: Desk, { name, agent, folder, works, at }: PuttingDown, { before, later, now }: { readonly before: ClosedCard | undefined; readonly later: NonNullable<ClosedCard['later']>; readonly now: number }): ClosedCard {
  const { address, stands, closedAt } = before ?? { address: { machine: desk.machine.id, number: desk.nextNumber }, stands: { at: null }, closedAt: now };
  return { address, name: asName(name), agent, folder, conversation: null, ...chosenAt(works, now), stands: asTheirs(stands, findSpot(boardOf(desk).lanes, at ?? null)?.at ?? null), closedAt, later };
}

/** The person puts a piece of work on the board and begins with it later, or writes one anew that lies there. No terminal is opened. */
export function putDown(desk: Desk, by: Author, deed: PuttingDown, now: Now): Outcome {
  const [why, later] = [mayStart(by) ? whyNot(deed, now) ?? whyNotHere(desk, deed) : NOT_FROM_THERE, wordsIn(deed)];
  if (why !== null) return refused(why);
  if ('refused' in later) return refused(later.refused);
  const { closed } = boardOf(desk);
  const before = deed.card === undefined ? undefined : taskWith(desk, deed.card);
  const card = cardFor(desk, deed, { before, later, now: now.now });
  const there = before === undefined ? [...closed, card] : closed.map((one) => (one === before ? card : one));
  return done(withPutDown(withBoard({ ...desk, nextNumber: Math.max(desk.nextNumber, card.address.number + 1) }, { closed: there }), before ?? null, card));
}

/** The terminal that was opened has the card from now on. Its time begins now: until then nobody has worked on it. */
function given({ nextNumber }: Desk, outcome: Extract<Outcome, { kind: 'done' }>, task: ClosedCard, { stands, now }: { readonly stands: (opened: Standing) => Standing; readonly now: number }): Outcome {
  const opened = outcome.desk.terminals.find(({ address }) => address.number === nextNumber);
  // The person was led to another terminal that has this conversation already, and the card waits on.
  if (opened === undefined) return outcome;
  const there = stands(opened.stands ?? { at: null });
  const desk = takenOver(outcome.desk, task, opened, { ...there, ...(there.at === null ? {} : { trail: { since: now } }) });
  return { ...outcome, desk: change(desk, opened.address, { wasTask: true }) };
}

/** The person begins with it, as it stands there. */
export function beginTask(desk: Desk, by: Author, task: ClosedCard, now: Now): Outcome {
  const { name, agent, folder, works } = task;
  const outcome = open(desk, by, { kind: 'open', name, agent, folder, words: firstWordsOf(desk, task), ...(works === undefined ? {} : { works: { model: works.model, effort: works.effort } }) }, now);
  return outcome.kind === 'refused' ? outcome : given(desk, outcome, task, { stands: () => task.stands, now: now.now });
}

/** They have begun with it in the form, where they may have said another stage, or none. */
export function withItsTask(desk: Desk, outcome: Outcome, card: Address | undefined, now: number): Outcome {
  const task = card === undefined ? undefined : taskWith(desk, card);
  if (task === undefined || outcome.kind === 'refused') return outcome;
  return given(desk, outcome, task, { stands: ({ at, offers }) => ({ ...asTheirs(task.stands, at), ...(offers === undefined ? {} : { offers }) }), now });
}
