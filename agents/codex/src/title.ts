import type { AgentNews } from '@gripterm/core';

type State = Extract<AgentNews, { kind: 'state' }>['state'];

/** Asks for the title we can read, for one run: nothing in the person's own settings changes. */
export const SAY_IT_IN_THE_TITLE = ['-c', "tui.terminal_title=['activity','run-state','session-id','thread-title']"];

/** The words of `run-state`. "Waiting" is a command in the background: the agent waits, not the person. */
const STATES: Readonly<Record<string, State>> = {
  Ready: { kind: 'idle' },
  Working: { kind: 'working' },
  Thinking: { kind: 'working' },
  Waiting: { kind: 'working' },
  Starting: { kind: 'starting' },
  'Action Required': { kind: 'waiting', about: null },
};

/** Before the words come a turning sign while it works and a blinking one while it waits. */
const SIGN = /^(?:[\u2800-\u28FF]|\[ [!.] \])\s*/u;
const PATH = /[\\/]/u;
/** The number of the conversation is cut to fit the title. */
const CUT_ID = /^([\da-f-]+)(?:\.\.\.)?$/u;
const BETWEEN = ' | ';

export interface Title {
  /** Null when the title says nothing: the console puts the path of the program there first. */
  readonly state: State | null;
  readonly conversation: string | null;
  /** What the conversation is called, and a long name is cut. A newer Codex shows its number there as long as it is not called anything. */
  readonly name: string | null;
}

const isItsNumber = (name: string, conversation: string | null): boolean => conversation !== null && CUT_ID.exec(name)?.[1]?.startsWith(conversation.slice(0, name.length)) === true;

export function readTitle(title: string): Title {
  const [words = '', id = '', ...rest] = title.replace(SIGN, '').split(BETWEEN);
  const said = words.trim();
  if (said === '' || PATH.test(said)) return { state: null, conversation: null, name: null };
  const conversation = CUT_ID.exec(id)?.[1] ?? null;
  const name = rest.join(BETWEEN).trim();
  return { state: STATES[said] ?? { kind: 'unclear' }, conversation, name: name === '' || isItsNumber(name, conversation) ? null : name };
}
