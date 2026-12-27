import type { TerminalState } from '@gripterm/core';

/** What the model behind an agent is told to do. */
export type Order = 'answer' | 'ask' | 'fail' | 'think';

/** What a person can do with every agent, each in its own keys. */
export interface Hands {
  readonly say: (order: Order) => Promise<void>;
  readonly allow: () => Promise<void>;
  readonly refuse: () => Promise<void>;
  readonly interrupt: () => Promise<void>;
  readonly beginAnew: () => Promise<void>;
}

interface Expected {
  readonly kind: TerminalState['kind'];
  /** Whose deed it follows. The list has to show it soon after that. */
  readonly after: 'model' | 'person';
}

interface Question {
  readonly what: string;
  readonly act: (hands: Hands) => Promise<void>;
  /** The states the list has to show, in this order. */
  readonly shows: readonly Expected[];
}

const WORKS: Expected = { kind: 'working', after: 'person' };
const says = (order: Order) => async (hands: Hands): Promise<void> => { await hands.say(order); };

/**
 * The same questions for every agent: does the list say what is going on?
 *
 * An agent that needs a question of its own here has leaked into the common part.
 */
export const EXAM: readonly Question[] = [
  { what: 'it answers', act: says('answer'), shows: [WORKS, { kind: 'idle', after: 'model' }] },
  { what: 'it asks for something it may not do alone', act: says('ask'), shows: [WORKS, { kind: 'waiting', after: 'model' }] },
  { what: 'it was allowed', act: async (hands) => { await hands.allow(); }, shows: [WORKS, { kind: 'idle', after: 'model' }] },
  { what: 'it asks once more', act: says('ask'), shows: [WORKS, { kind: 'waiting', after: 'model' }] },
  { what: 'it was refused', act: async (hands) => { await hands.refuse(); }, shows: [{ kind: 'idle', after: 'person' }] },
  { what: 'it thinks for long', act: says('think'), shows: [WORKS] },
  { what: 'it was interrupted', act: async (hands) => { await hands.interrupt(); }, shows: [{ kind: 'idle', after: 'person' }] },
  { what: 'its service refuses', act: says('fail'), shows: [WORKS, { kind: 'idle', after: 'model' }] },
  { what: 'it begins a new conversation', act: async (hands) => { await hands.beginAnew(); }, shows: [] },
  { what: 'it answers there', act: says('answer'), shows: [WORKS, { kind: 'idle', after: 'model' }] },
];
