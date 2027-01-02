import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { hasFinished } from './finished';
import { asksToWrite, isDue, waitsForAReply } from './links';

/** New work is not to pile up while the old one waits for the person. */
const MOST_NOT_DONE = 8;
/** One that opens terminals and ends them at once comes to an end here. */
export const MOST_IN_ALL = 30;

const BY_STATE: Readonly<Partial<Record<TerminalState['kind'], string>>> = {
  starting: 'is starting', working: 'is working', waiting: 'waits for the person', background: 'has a command running', unclear: 'does something nobody can read', stopped: 'has ended',
};

/** What holds one that is at rest, the first of these that is true. */
const AT_REST: readonly (readonly [(terminals: readonly Terminal[], one: Terminal) => boolean, string])[] = [
  [(_all, { reason }) => reason?.kind === 'asks', 'has asked the person something'],
  [(_all, { isRefused }) => isRefused === true, 'was refused by its service'],
  [(_all, { isDone }) => isDone !== true, 'has not begun or was stopped'],
  [(_all, { note = null }) => note !== null, 'has a note of the person'],
  [(_all, { begun = false }) => begun, 'has something begun in its line'],
  [(_all, { toSend = null }) => toSend !== null, 'has words of the person to hear'],
  [(all, one) => asksToWrite(all, one) !== null, 'waits until the person lets it write on'],
  [(_all, { mail = [], owed = [] }) => mail.some(isDue) || owed.length > 0, 'is about to read what others have written to it'],
  [(all, one) => waitsForAReply(all, one), 'waits for a reply of the one who has opened it'],
  [(_all, { expects = null }) => expects !== null, 'has come to an end without the answer that is waited for'],
];

/** Why this one is not done, in a few words for whoever would like to have its place. */
export function whatItDoes(terminals: readonly Terminal[], terminal: Terminal): string {
  const atRest = AT_REST.find(([is]) => is(terminals, terminal))?.[1] ?? 'waits for those it has opened itself';
  return `"${terminal.name}" ${BY_STATE[terminal.state.kind] ?? atRest}`;
}

/** Why no agent may open another terminal now; null when there is room. The person has no limit. */
export function noRoom({ terminals }: Desk): string | null {
  const opened = terminals.filter(({ origin }) => origin?.by === 'agent');
  if (opened.length >= MOST_IN_ALL) return `There are ${MOST_IN_ALL} terminals already that agents have opened. The person has to close some of them first.`;
  const busy = opened.filter((one) => !hasFinished(terminals, one));
  return busy.length < MOST_NOT_DONE ? null : `${MOST_NOT_DONE} terminals that agents have opened are not done yet, and that is the most: ${busy.map((one) => whatItDoes(terminals, one)).join(', ')}. Do not try again. Tell the person.`;
}
