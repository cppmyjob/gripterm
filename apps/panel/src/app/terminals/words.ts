import type { TerminalState } from '@gripterm/core';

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
