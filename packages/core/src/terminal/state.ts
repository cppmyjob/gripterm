/** What a terminal is doing, in the words a person asks in: does it work, and does it need me? */
export type TerminalState =
  | { readonly kind: 'starting' }
  | { readonly kind: 'working' }
  /** It needs a person. `about` is what the agent says it needs, when it says so. */
  | { readonly kind: 'waiting'; readonly about: string | null }
  | { readonly kind: 'idle' }
  /** The agent runs and does not say what it is doing. Better than a guess. */
  | { readonly kind: 'unclear' }
  /** There is no program. `why` is there when it could not even start. */
  | { readonly kind: 'stopped'; readonly code: number | null; readonly why: string | null };

const LOSES_SOMETHING: Readonly<Record<TerminalState['kind'], boolean>> = {
  starting: false,
  working: true,
  waiting: true,
  idle: false,
  unclear: true,
  stopped: false,
};

/** Closing it now would interrupt something, so the person is asked first. */
export const inTheMiddle = (state: TerminalState): boolean => LOSES_SOMETHING[state.kind];
