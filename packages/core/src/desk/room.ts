import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { hasFinished } from './finished';

/** New work is not to pile up while the old one waits for the person. */
const MOST_NOT_DONE = 8;
/** One that opens terminals and ends them at once comes to an end here. */
export const MOST_IN_ALL = 30;

const BY_STATE: Readonly<Partial<Record<TerminalState['kind'], string>>> = {
  starting: 'is starting', working: 'is working', waiting: 'waits for the person', background: 'has a command running', unclear: 'does something nobody can read', stopped: 'has ended',
};

/** Why this one is not done, in a few words for whoever would like to have its place. */
export function whatItDoes({ name, state, reason, note, isDone, begun = false }: Terminal): string {
  const left = (note ?? null) !== null ? 'has a note of the person' : begun ? 'has something begun in its line' : 'waits for those it has opened itself';
  const atRest = reason?.kind === 'asks' ? 'has asked the person something' : isDone === true ? left : 'has not begun or was stopped';
  return `"${name}" ${BY_STATE[state.kind] ?? atRest}`;
}

/** Why no agent may open another terminal now; null when there is room. The person has no limit. */
export function noRoom({ terminals }: Desk): string | null {
  const opened = terminals.filter(({ origin }) => origin?.by === 'agent');
  if (opened.length >= MOST_IN_ALL) return `There are ${MOST_IN_ALL} terminals already that agents have opened. The person has to close some of them first.`;
  const busy = opened.filter((one) => !hasFinished(terminals, one));
  return busy.length < MOST_NOT_DONE ? null : `${MOST_NOT_DONE} terminals that agents have opened are not done yet, and that is the most: ${busy.map(whatItDoes).join(', ')}. Do not try again. Tell the person.`;
}
