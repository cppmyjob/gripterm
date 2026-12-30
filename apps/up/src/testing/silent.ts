import type { Agent } from '@gripterm/core';
import type { Conversations } from '../storage/conversations';

const nothing = (): null => null;

/** An agent whose screen says nothing at all. */
export const SILENT: Pick<Agent, 'line' | 'said' | 'sends'> = { line: nothing, said: nothing, sends: ['\r'] };

/** Nobody remembers what was noted about a conversation. */
export const FORGETS: Pick<Conversations, 'keep' | 'notesOf'> = { keep: nothing, notesOf: () => nothing };
