import type { AgentNews } from '@gripterm/core';

type State = Extract<AgentNews, { kind: 'state' }>['state'];

/** Who runs on this computer right now, in the words of the program itself. */
export const LISTING = ['agents', '--json'];
/** The terminal runs without the background view, and the listing is a part of that view. */
export const WITH_THE_VIEW = { CLAUDE_CODE_DISABLE_AGENT_VIEW: null };

/** What it waits for while a window of its own is open: a list to choose from, or its settings. */
export const DIALOG = 'dialog open';

export interface Listed {
  readonly pid: number | null;
  readonly sessionId: string | null;
  /** Null for the first moments: the record is there before its state. */
  readonly status: string | null;
  readonly waitingFor: string | null;
  /** Where it works now. */
  readonly cwd: string | null;
  /** What the conversation is called. */
  readonly name: string | null;
}

const textOf = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);

function listed(entry: unknown): Listed {
  const { pid, sessionId, status, waitingFor, cwd, name } = (entry ?? {}) as Readonly<Record<string, unknown>>;
  return { pid: typeof pid === 'number' ? pid : null, sessionId: textOf(sessionId), status: textOf(status), waitingFor: textOf(waitingFor), cwd: textOf(cwd), name: textOf(name) };
}

/** Null when it is not a listing at all. An empty machine is an empty list, and that is something else. */
export function readListing(printed: string | null): readonly Listed[] | null {
  try {
    const value: unknown = JSON.parse(printed ?? '');
    return Array.isArray(value) ? value.map(listed) : null;
  } catch {
    return null;
  }
}

export function stateOf({ status, waitingFor }: Listed): State {
  switch (status) {
    case 'busy': return { kind: 'working' };
    case 'idle': return { kind: 'idle' };
    case 'waiting': return { kind: 'waiting', about: waitingFor };
    // A word of a newer program. Better no answer than a wrong one.
    default: return { kind: 'unclear' };
  }
}
