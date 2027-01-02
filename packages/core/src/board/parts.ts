import { type Desk, change } from '../desk/desk';
import { mainsOf } from '../desk/groups';
import { asksToWrite, hasOpened, isDue, waitsForAReply } from '../desk/links';
import { whyCome } from '../desk/messages';
import { hasWordsFor } from '../desk/to-send';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import type { Spot } from './board';
import { asTheirs, withStanding } from './cards';
import { workOf } from './stages';
import { type Workflow, asksOnTheWay, isSameName } from './workflow';

/** Its turn goes on, or its program asks something. Nobody has anything to wait for of one that was done before its program was started again. */
const GOES_ON: ReadonlySet<TerminalState['kind']> = new Set(['unclear', 'waiting']);
/** Somebody has waited for its answer, and has it. What it has left running holds nobody any more. */
const hasAnswered = ({ answers, expects = null }: Terminal): boolean => answers !== undefined && expects === null;
/** It is about to begin a turn: with words that were sent to it, or with what it is to be told. */
const isToBegin = (terminal: Terminal): boolean => { const { isCalled = false, mail = [], owed = [] } = terminal; return isCalled || hasWordsFor(terminal) || mail.some(isDue) || owed.length > 0; };

/** Its turn goes on, or a command runs of which it has not told yet. One that only starts has words to begin with, or nothing to do. */
const goesOn = (terminal: Terminal): boolean => { const { state: { kind }, isDone = null } = terminal; return kind === 'working' || (GOES_ON.has(kind) && isDone !== true) || (kind === 'background' && !hasAnswered(terminal)); };
/** This one has not come to an end yet with what it was opened for: it works, or waits for an answer, of the person or of the one who has opened it. */
export function isAtWork(terminals: readonly Terminal[], terminal: Terminal): boolean {
  if (terminal.state.kind === 'stopped') return false;
  return goesOn(terminal) || terminal.reason?.kind === 'asks' || isToBegin(terminal) || waitsForAReply(terminals, terminal);
}

const ownOf = ({ terminals }: Pick<Desk, 'terminals'>, main: Terminal): readonly Terminal[] => terminals.filter((one) => hasOpened(main, one) && isAtWork(terminals, one));
/** Its agent has come to rest, and nobody has to come there: it waits for those it has opened in this conversation. */
export const waitsForIts = (desk: Pick<Desk, 'board' | 'terminals'>, terminal: Terminal): boolean => terminal.state.kind === 'idle' && whyCome(desk, terminal) === null && ownOf(desk, terminal).length > 0;

/** Its turn is over, and the next one does not begin in a moment: with the news that it may go on, for example. It asks for nothing either. */
function isAtRest(terminals: readonly Terminal[], terminal: Terminal): boolean {
  const { state: { kind }, reason, stands } = terminal;
  return (kind === 'idle' || kind === 'background') && reason?.kind !== 'asks' && stands?.wish === undefined && stands?.mayGo === undefined && !isToBegin(terminal) && asksToWrite(terminals, terminal) === null;
}

/** The earliest stage where one of those works that have the last word; null when that is none, or the card stands there. */
function earliest({ stages }: Workflow, at: Spot, own: readonly Terminal[]): string | null {
  const places = own.flatMap(({ stands }) => (stands?.leads === true && isSameName(stands.at?.workflow ?? '', at.workflow) ? [stages.findIndex(({ id }) => isSameName(id, stands.at?.stage ?? ''))] : []));
  const to = stages[Math.min(...places.filter((place) => place !== -1))];
  return to === undefined || isSameName(to.id, at.stage) ? null : to.id;
}

/** Where the card of this one goes now after those it has opened; null when it stays. Past a stage that asks first it goes only when the person lets it. */
function whereTo(desk: Desk, main: Terminal): Spot | null {
  const work = isAtRest(desk.terminals, main) ? workOf(desk, main) : null;
  if (work?.workflow.agentsMove !== true) return null;
  const { workflow, stands: { at } } = work;
  const to = earliest(workflow, at, ownOf(desk, main));
  return to === null || asksOnTheWay(workflow, at.stage, to) ? null : { ...at, stage: to };
}

/** A card goes after the work: while its own agent rests it stands where the earliest of those works that it has opened. The very same desk when nobody leads it anywhere. */
export function withFollowing(desk: Desk): Desk {
  if (!desk.terminals.some(({ stands }) => stands?.leads === true)) return desk;
  return mainsOf(desk.terminals).reduce((now, main) => {
    const [to, { address, stands = { at: null } }] = [whereTo(now, main), main];
    const { isLent } = stands;
    return to === null ? now : change(withStanding(now, address.number, { ...asTheirs(stands, to), ...(isLent === undefined ? {} : { isLent }) }), address, { movedFrom: stands, hasFollowed: true });
  }, desk);
}
