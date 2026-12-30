import type { Terminal } from '../terminal/terminal';
import type { NewsOfTurns } from './turns';

/** The end of a turn that was read. Of one without words it is certain that there are none. */
const READ: ReadonlySet<string> = new Set(['question', 'silent', 'words']);

/** What a turn that is over says about its terminal being done with the work. When there was none it is as it was before. */
export function doneAfter({ isDone = null, wasDone = null }: Pick<Terminal, 'isDone' | 'wasDone'>, news: NewsOfTurns): Pick<Terminal, 'isDone'> {
  if (news.kind !== 'turn-over') return {};
  const now = news.how === 'shortened' ? wasDone : READ.has(news.how);
  return now === isDone ? {} : { isDone: now };
}

/** Nothing of it goes on, and nothing waits to be given to it. */
const rests = ({ state, begun = false, firstWords = null }: Terminal): boolean => state.kind !== 'background' && state.kind !== 'unclear' && !begun && firstWords === null;
/** What nobody has seen yet calls nobody: somebody else may have taken it. */
const callsNobody = ({ reason, note }: Terminal): boolean => (reason?.kind ?? 'unseen') === 'unseen' && (note ?? null) === null;

/** Its work is done, and nobody has to come for anything it has left. */
export const isFinished = (terminal: Terminal): boolean => terminal.isDone === true && rests(terminal) && callsNobody(terminal);
