import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import { groupOf } from './groups';
import type { NewsOfTurns } from './turns';

/** The end of a turn that was read. Of one without words it is certain that there are none. */
const READ: ReadonlySet<string> = new Set(['question', 'silent', 'words']);

/** What a turn that is over says about its terminal being done with the work. When there was none it is as it was before. */
export function doneAfter({ isDone = null, wasDone = null }: Pick<Terminal, 'isDone' | 'wasDone'>, news: NewsOfTurns): Pick<Terminal, 'isDone'> {
  if (news.kind !== 'turn-over') return {};
  const now = news.how === 'shortened' ? wasDone : READ.has(news.how);
  return now === isDone ? {} : { isDone: now };
}

const GOES_ON: ReadonlySet<TerminalState['kind']> = new Set(['background', 'unclear']);
/** The person has something for it: begun in its line, given to it for its start, or said to it a moment ago. */
const hasWords = ({ begun = false, firstWords = null, answered = null }: Terminal): boolean => begun || firstWords !== null || answered !== null;
/** Nothing of it goes on, and nothing waits to be given to it. */
const rests = (terminal: Terminal): boolean => !GOES_ON.has(terminal.state.kind) && !hasWords(terminal) && (terminal.owed ?? []).length === 0;
/** What nobody has seen yet calls nobody: somebody else may have taken it. */
const callsNobody = ({ reason }: Terminal): boolean => (reason?.kind ?? 'unseen') === 'unseen';

/** Its work is done, and nobody has to come for anything it has left. */
const hasDone = (terminal: Terminal): boolean => terminal.isDone === true && rests(terminal) && callsNobody(terminal);
/** And the person has nothing in mind with it. */
export const isFinished = (terminal: Terminal): boolean => hasDone(terminal) && (terminal.note ?? null) === null;

/** Everybody it has opened itself is done too, by the same rule. */
function hasGathered(terminals: readonly Terminal[], { address }: Terminal, isOver: (one: Terminal) => boolean): boolean {
  return terminals.every((one) => one.origin?.by !== 'agent' || one.origin.number !== address.number || (isOver(one) && hasGathered(terminals, one, isOver)));
}

/** It is done, and so is everything it has begun. */
export const hasFinished = (terminals: readonly Terminal[], terminal: Terminal): boolean => isFinished(terminal) && hasGathered(terminals, terminal, isFinished);

/** Somebody waits for its answer, and was not told yet that there is none. */
export const isWaitedFor = ({ expects = null, saidStop = false }: Terminal): boolean => expects !== null && !saidStop;
/** Nothing more comes from it by itself: its program has ended, or its work is done, whatever the person has noted on it. */
const isOver = (terminal: Terminal): boolean => terminal.state.kind === 'stopped' || hasDone(terminal);
/** The same, when it has nobody to hear from any more: whoever still has to hear that another one has stopped goes on then. */
export const hasStopped = (terminals: readonly Terminal[], terminal: Terminal): boolean => terminal.state.kind === 'stopped' || (hasDone(terminal) && hasGathered(terminals, terminal, (one) => isOver(one) && !isWaitedFor(one)));

/** Those in the group of this one who have done what they were opened for, and can go. Never one that was opened by itself: the person has a use of their own for that. */
export const finishedIn = (terminals: readonly Terminal[], terminal: Terminal): readonly Terminal[] => groupOf(terminals, terminal).filter((one) => one.origin !== undefined && (one.expects ?? null) === null && hasFinished(terminals, one));
