import type { Terminal } from '../terminal/terminal';
import { type Desk, change, find, sameConversation } from './desk';

/** A conversation that a terminal has left: what the person has noted there, and what it was. */
export interface Left {
  readonly agent: string;
  readonly conversation: string;
  readonly name: string;
  readonly folder: string;
  readonly note: string | null;
}

/** It is in this conversation there too. */
const isStillIn = (desk: Desk, { address }: Terminal, id: string): boolean => {
  const conversation = find(desk, address)?.conversation ?? null;
  return conversation !== null && sameConversation(conversation.id, id);
};

/** Those that were left on the way from one desk to the next: with the terminal, or for another one. */
export function leftOn(before: Desk, after: Desk): readonly Left[] {
  return before.terminals.flatMap((terminal) => {
    const { agent, conversation, name, folder, note = null } = terminal;
    return conversation === null || isStillIn(after, terminal, conversation.id) ? [] : [{ agent, conversation: conversation.id, name, folder, note }];
  });
}

/** The desk with what was noted about the conversations that its terminals have come to. A note that stands there already gives way only when it waits with the conversation before. */
export function withNotesOf(before: Desk, after: Desk, noteOf: (agent: string, conversation: string) => string | null): Desk {
  return after.terminals.reduce((desk, terminal) => {
    const { address, agent, conversation, note = null } = terminal;
    if (conversation === null || isStillIn(before, terminal, conversation.id)) return desk;
    const waits = (find(before, address)?.conversation ?? null) !== null;
    const known = note === null || waits ? noteOf(agent, conversation.id) : null;
    return known === null ? desk : change(desk, address, { note: known });
  }, after);
}
