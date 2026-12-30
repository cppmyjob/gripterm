import { type TerminalState, reasonShown } from '@gripterm/core';
import type { ReasonView, TerminalView } from '@gripterm/protocol';

const SECOND = 1000;
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
/** A state that has just begun would only flicker with its seconds. */
const JUST_NOW = 5000;

const UNITS = [[DAY, 'd'], [HOUR, 'h'], [MINUTE, 'min'], [SECOND, 's']] as const;

/** Short enough for a list, and never more exact than somebody needs. */
export function howLong(ms: number): string {
  const [length, name] = UNITS.find(([unit]) => ms >= unit) ?? [SECOND, 's'];
  return ms < JUST_NOW ? 'now' : `${Math.floor(ms / length)} ${name}`;
}

/** Nobody counts the days of something that is older. */
const OLD = 2_592_000_000;

/** How long ago something was, or on which day. */
export const when = (at: number, now: number): string => (now - at < OLD ? howLong(now - at) : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }));

function wordsForTheEnd({ code, why }: Extract<TerminalState, { kind: 'stopped' }>): string {
  if (why !== null) return 'did not start';
  return code === null || code === 0 ? 'ended' : `ended with code ${code}`;
}

/** What a person reads next to the name of a terminal. */
export function wordsFor(state: TerminalState): string {
  switch (state.kind) {
    case 'starting': return 'starting';
    case 'working': return 'working';
    case 'waiting': return state.about === null ? 'waits for you' : `waits for you: ${state.about}`;
    case 'idle': return 'free';
    case 'background': return 'command still running';
    case 'unclear': return 'unclear, have a look';
    case 'stopped': return wordsForTheEnd(state);
  }
}

const WHY: Readonly<Record<ReasonView['kind'], string>> = { asks: 'asks you', 'writes-on': 'asks you', unseen: 'not seen yet', 'cut-off': 'was cut off at work', 'command-cut-off': 'its command was cut off' };

/** By the calendar: also what was asked shortly before midnight was asked yesterday. */
function isYesterday(at: number, now: number): boolean {
  const day = new Date(now);
  day.setDate(day.getDate() - 1);
  return new Date(at).toDateString() === day.toDateString();
}

/** The long ones as they stand in a row they share with a name. */
const IN_ONE_ROW: Readonly<Record<string, string>> = {
  'unclear, have a look': 'unclear', 'was cut off at work': 'was cut off', 'its command was cut off': 'command cut off',
  'asked you yesterday': 'asked yesterday', 'asked you earlier': 'asked earlier',
};
export const inOneRow = (word: string): string => IN_ONE_ROW[word] ?? word;

/** It was opened for some work, and that is done. */
export const FINISHED = 'finished';
type Said = Pick<TerminalView, 'forMs' | 'reason' | 'state'> & Partial<Pick<TerminalView, 'canGo'>>;

/** What the agent says of itself, in one word. Whether it works or a command it has left behind makes no difference to somebody who waits for the end. */
function wordOf({ state, canGo = false }: Said, isAskedBelow: boolean): string {
  if (state.kind === 'background') return 'working';
  if (state.kind === 'idle' && canGo) return FINISHED;
  return wordsFor(state.kind === 'waiting' && isAskedBelow ? { ...state, about: null } : state);
}

/** What stands beside a name: why the person should come, or what the agent says of itself; and for how long that has been so. What it asks may stand below that, and then it is not said twice. */
export function inWords(terminal: Said, { now, passed }: { readonly now: number; readonly passed: number }, isAskedBelow = false): { readonly word: string; readonly time: string } {
  const why = reasonShown(terminal);
  const ms = (why?.forMs ?? terminal.forMs) + passed;
  const time = howLong(ms);
  if (why === null) return { word: wordOf(terminal, isAskedBelow), time };
  if (why.kind !== 'asks' || !why.isEarlier) return { word: WHY[why.kind], time };
  return { word: isYesterday(now - ms, now) ? 'asked you yesterday' : 'asked you earlier', time };
}
