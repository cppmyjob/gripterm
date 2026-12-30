import type { TerminalState } from '../terminal/state';
import type { Owed, Terminal } from '../terminal/terminal';

const AT_REST: ReadonlySet<TerminalState['kind']> = new Set(['background', 'idle']);

/** Of the person: begun in its line, or given to it for its start. */
const holdsWords = ({ begun = false, firstWords = null }: Terminal): boolean => begun || firstWords !== null;

/**
 * What this one can be told now of those it has opened; null when there is nothing, or when it
 * has to wait. An agent takes what stands in its line for the words of the person. So nothing
 * is put there while it may have asked them something, or while their own words are there.
 */
export function toTell(terminal: Terminal): Owed | null {
  const { state, isDone, reason, owed } = terminal;
  const isFree = AT_REST.has(state.kind) && isDone === true && reason?.kind !== 'asks';
  return isFree && !holdsWords(terminal) ? owed?.[0] ?? null : null;
}

/** For the agent that reads it. The name of the terminal is not in it: an agent has made that up. */
export const phraseFor = ({ from, answer }: Owed): string => `Gripterm, not the person: terminal t${from} ${answer === null ? 'has stopped without an answer. Do not open it again, tell the person.' : `answered: ${answer}`}`;
