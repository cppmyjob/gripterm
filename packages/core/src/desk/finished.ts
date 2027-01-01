import type { Address } from '../terminal/address';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { groupOf } from './groups';
import { asksToWrite, isDue, isWrittenTo, openerOf, waitsForAReply } from './links';
import type { NewsOfTurns } from './turns';

/** The end of a turn that was read. Of one without words it is certain that there are none. */
const READ: ReadonlySet<string> = new Set(['question', 'silent', 'words']);

/** What a turn that is over says about its terminal being done with the work. When there was none it is as it was before. */
export function doneAfter({ isDone = null, wasDone = null, isRefused = false }: Pick<Terminal, 'isDone' | 'isRefused' | 'wasDone'>, news: NewsOfTurns): Pick<Terminal, 'isDone' | 'isRefused'> {
  if (news.kind !== 'turn-over') return {};
  if (news.how === 'shortened') return wasDone === isDone ? {} : { isDone: wasDone };
  const [now, refuses] = [READ.has(news.how), news.isRefused === true];
  return { ...(now === isDone ? {} : { isDone: now }), ...(refuses === isRefused ? {} : { isRefused: refuses }) };
}

const GOES_ON: ReadonlySet<TerminalState['kind']> = new Set(['background', 'unclear']);
/** The person has something for it: begun in its line, given to it for its start, or said to it a moment ago. */
const hasWords = ({ begun = false, firstWords = null, answered = null }: Terminal): boolean => begun || firstWords !== null || answered !== null;
/** What it is still to be told of: what came of others, or that somebody has written. */
const hasNews = ({ owed = [], mail = [] }: Terminal): boolean => owed.length > 0 || mail.some(isDue);
/** Nothing of it goes on, and nothing waits to be given to it. */
const rests = (terminal: Terminal): boolean => !GOES_ON.has(terminal.state.kind) && !hasWords(terminal) && !hasNews(terminal);
/** What nobody has seen yet calls nobody: somebody else may have taken it. */
const callsNobody = ({ reason }: Terminal): boolean => (reason?.kind ?? 'unseen') === 'unseen';

/** Its work is done, and nobody has to come for anything it has left. */
const hasDone = (terminal: Terminal): boolean => terminal.isDone === true && rests(terminal) && callsNobody(terminal);
/** Something of others holds it: what it has not read, a reply it waits for, or what it would write, or where it would go on to, and may not without the person. */
const isHeld = (terminals: readonly Terminal[], terminal: Terminal): boolean => (terminal.mail ?? []).length > 0 || terminal.stands?.wish !== undefined || terminal.stands?.mayGo === true || waitsForAReply(terminals, terminal) || asksToWrite(terminals, terminal) !== null;
/** Its work is done, its service has not refused, nobody is about to say something to it, and the person has nothing in mind with it. */
const isFinished = (terminals: readonly Terminal[], terminal: Terminal): boolean => hasDone(terminal) && terminal.isRefused !== true && (terminal.note ?? null) === null && !isHeld(terminals, terminal);

/** Everybody it has opened itself is done too, by the same rule. */
function hasGathered(terminals: readonly Terminal[], { address }: Terminal, isOver: (one: Terminal) => boolean): boolean {
  return terminals.every((one) => one.origin?.by !== 'agent' || one.origin.number !== address.number || (isOver(one) && hasGathered(terminals, one, isOver)));
}

/** It is done, and so is everything it has begun. */
export const hasFinished = (terminals: readonly Terminal[], terminal: Terminal): boolean => isFinished(terminals, terminal) && hasGathered(terminals, terminal, (one) => isFinished(terminals, one));

/** Somebody waits for its answer, and was not told yet that there is none. */
export const isWaitedFor = ({ expects = null, saidStop = false }: Terminal): boolean => expects !== null && !saidStop;
/** Nothing more comes from it by itself: its program has ended, or its work is done, whatever the person has noted on it. */
const isOver = (terminal: Terminal): boolean => terminal.state.kind === 'stopped' || hasDone(terminal);
/** Whoever waits for a reply goes on when that comes. One whose service has refused does not. */
const mayGoOn = (terminals: readonly Terminal[], terminal: Terminal): boolean => terminal.isRefused !== true && waitsForAReply(terminals, terminal);
/** Nothing comes from it any more to the one who has opened it: that one has heard so, or it waits for a reply of theirs itself. */
const isSilent = (terminals: readonly Terminal[], terminal: Terminal): boolean => isOver(terminal) && (!isWaitedFor(terminal) || waitsForAReply(terminals, terminal));
/** The same, when it has nobody to hear from any more: whoever still has to hear that another one has stopped goes on then. */
export const hasStopped = (terminals: readonly Terminal[], terminal: Terminal): boolean => terminal.state.kind === 'stopped' || (hasDone(terminal) && !mayGoOn(terminals, terminal) && hasGathered(terminals, terminal, (one) => isSilent(terminals, one)));

/** Those in the group of this one who have done what they were opened for, and can go. Never one that was opened by itself: the person has a use of their own for that. */
export const finishedIn = (terminals: readonly Terminal[], terminal: Terminal): readonly Terminal[] => groupOf(terminals, terminal).filter((one) => one.origin !== undefined && (one.expects ?? null) === null && hasFinished(terminals, one));

/** With its answer given nothing holds it that it has left running or has written, and nothing more comes when its program has ended. */
function asAnswered(terminal: Terminal): Terminal {
  if (terminal.closes !== 'answered') return terminal;
  const { state: { kind }, isDone = null } = terminal;
  return { ...terminal, wrote: null, isDone: isDone === true || kind === 'stopped', ...(kind === 'background' ? { state: { kind: 'idle' } } : {}) };
}
/** It was opened to close by itself. Its answer was given, or whoever has opened it is still there: otherwise nobody would know what came of it. */
const mayClose = (terminals: readonly Terminal[], terminal: Terminal): boolean => terminal.closes === 'answered' || (terminal.closes === 'done' && openerOf(terminals, terminal) !== undefined);
/** Nobody has asked for an answer, or it was given. */
const isHeard = ({ closes, answers }: Terminal): boolean => closes === 'answered' || answers === undefined;
const CAN_CLOSE: ReadonlySet<TerminalState['kind']> = new Set(['idle', 'stopped']);
function canClose(terminals: readonly Terminal[], terminal: Terminal): boolean {
  const then = asAnswered(terminal);
  return mayClose(terminals, terminal) && isHeard(terminal) && CAN_CLOSE.has(then.state.kind) && !isWrittenTo(terminals, terminal) && hasFinished(terminals, then);
}
/** Those that were opened to close by themselves and have done their work. */
export const toClose = ({ terminals }: Desk): readonly Address[] => terminals.filter((one) => canClose(terminals, one)).map(({ address }) => address);

/** When this one closes by itself: `later`, with the end of its work, or `now`, as soon as the person leaves it alone. `wanted` when it does so in the middle of its work, because an agent wants that. Null when only they close it. */
export function closingOf(terminals: readonly Terminal[], terminal: Terminal): 'later' | 'now' | 'wanted' | null {
  if (terminal.closes === 'now') return terminal.hadPerson === false ? 'wanted' : null;
  if (!mayClose(terminals, terminal) || (terminal.note ?? null) !== null) return null;
  return canClose(terminals, terminal) ? 'now' : 'later';
}
