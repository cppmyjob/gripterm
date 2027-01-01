import type { TerminalState } from './state';

/**
 * Why the person should come to a terminal, although its agent says nothing of the kind.
 * The window has concluded that by itself, so the words for it are not those of the agent.
 */
export interface Reason {
  /** Its turn has ended with a question, or has ended and nobody has looked; or it was at work, or a command of it was running, when everything was closed. Or it wants to go on writing to another one, or is ready for the next stage, and that is for the person to say. */
  readonly kind: 'asks' | 'command-cut-off' | 'cut-off' | 'ready' | 'unseen' | 'writes-on';
  /** When that was, by the clock of the machine. */
  readonly since: number;
  /** The name of the stage it is ready for. */
  readonly stage?: string | undefined;
  /** It was so before this program was started. Left out when it was not. */
  readonly isEarlier?: boolean | undefined;
  /** The person had said something in that turn, and has not seen what came of it. Left out for what the agent has said unasked. */
  readonly isUrgent?: boolean | undefined;
}

type Shown = Pick<Reason, 'isUrgent' | 'kind'>;

/** One in the list, and why the person should come there. */
export interface Listed<Why extends Shown = Shown> {
  readonly state: TerminalState;
  readonly reason?: Why | null;
  /** Those who have the turn there instead of the person. Nothing in it calls then. Null, or left out, when nobody has. */
  readonly turn?: object | null;
}

/** Whoever works, waits, has ended or cannot be read says so with the own word of the agent. The reason waits below it. */
const GIVES_WAY: Readonly<Record<TerminalState['kind'], boolean>> = {
  starting: true,
  idle: true,
  background: true,
  working: false,
  waiting: false,
  unclear: false,
  stopped: false,
};

/** As long as a command of the agent runs there is more to come, and all that it says unasked can be seen at once. Neither a question nor an answer waits for that. */
const isTooEarly = ({ state, reason }: Listed): boolean => state.kind === 'background' && reason?.kind === 'unseen' && reason.isUrgent !== true;

/** The one that stands in the list now. */
export const reasonShown = <Why extends Shown>({ state, reason = null, turn = null }: Listed<Why>): Why | null => (turn === null && GIVES_WAY[state.kind] && !isTooEarly({ state, reason }) ? reason : null);

const ASKS: ReadonlySet<Reason['kind'] | undefined> = new Set(['asks', 'ready', 'writes-on']);
/** The agent says that it waits, or it has asked in plain words or to go on, or the program asks for it. So many are counted above the list. */
export const needsThePerson = (terminal: Listed): boolean => (terminal.turn ?? null) === null && (terminal.state.kind === 'waiting' || ASKS.has(reasonShown(terminal)?.kind));

/** Since when it calls the person, for whatever reason; null when it does not. By that somebody tells one call from the next. */
export function callsSince(terminal: Listed<Reason> & { readonly since: number; readonly asked?: number | null }): number | null {
  const { state, since, asked, turn = null } = terminal;
  if (state.kind !== 'waiting') return reasonShown(terminal)?.since ?? null;
  return turn === null ? asked ?? since : null;
}
