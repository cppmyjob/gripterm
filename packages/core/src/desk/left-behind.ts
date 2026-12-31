import type { ClosedCard } from '../board/board';
import { boardOf, withBoard } from '../board/cards';
import { sameAddress } from '../terminal/address';
import type { Terminal } from '../terminal/terminal';
import { type Desk, find, sameConversation } from './desk';
import { everybody, withChange } from './leaving';

/** What is to be remembered of a conversation: what the person has noted there, and what it was. */
export interface Memory {
  readonly agent: string;
  readonly conversation: string;
  readonly name: string;
  readonly folder: string;
  /** Null when the person has taken it away. */
  readonly note: string | null;
}

const isIn = (terminal: Terminal | undefined, id: string): boolean => (terminal?.conversation ?? null) !== null && sameConversation(terminal?.conversation?.id ?? '', id);
const areTogether = (one: Terminal, other: Terminal): boolean => sameAddress(one.address, other.address) || (one.agent === other.agent && one.conversation !== null && isIn(other, one.conversation.id));

/** The cards of closed terminals that were in this conversation. */
function atCards(desk: Desk, { agent, conversation }: Terminal, note: string | null): Desk {
  const { closed } = boardOf(desk);
  const isOne = (card: ClosedCard): boolean => card.agent === agent && card.conversation !== null && conversation !== null && sameConversation(card.conversation.id, conversation.id);
  return closed.some(isOne) ? withBoard(desk, { closed: closed.map((card) => (isOne(card) ? { ...card, note } : card)) }) : desk;
}

/** A note is about a conversation, so it stands at every terminal that is in that one, and at what is left of closed ones, and there is only one. */
function atAll(desk: Desk, terminal: Terminal, noted: Pick<Terminal, 'isNoteAhead' | 'note'>): Desk {
  return everybody(desk).filter((one) => areTogether(terminal, one)).reduce((now, { address }) => withChange(now, address, noted), atCards(desk, terminal, noted.note ?? null));
}

/** The person has written this. Where nobody has said anything yet it is about what comes. */
export function withNote(desk: Desk, terminal: Terminal, note: string | null): Desk {
  const { conversation, isNoteAhead } = terminal;
  const isAhead = note !== null && (conversation === null || conversation.isNew === true);
  return atAll(desk, terminal, { note, ...(isAhead || isNoteAhead === true ? { isNoteAhead: isAhead } : {}) });
}

/** What there is to remember on the way from one desk to the next: a word of the person, at once, and what stands there when somebody leaves a conversation. */
export function toRemember(before: Desk, after: Desk): readonly Memory[] {
  return before.terminals.flatMap((terminal): readonly Memory[] => {
    const { address, agent, conversation, name, folder, note = null } = terminal;
    if (conversation === null) return [];
    const [now, about] = [find(after, address), { agent, conversation: conversation.id, name, folder }];
    if (!isIn(now, conversation.id)) return note === null ? [] : [{ ...about, note }];
    return (now?.note ?? null) === note ? [] : [{ ...about, note: now?.note ?? null }];
  });
}

/** Two notes about one conversation: nobody but the person takes one away. */
const joined = (...notes: readonly (string | null)[]): string | null => [...new Set(notes)].filter((note) => note !== null).join(' \u00B7 ') || null;

/** The terminal has come to an older conversation, or was opened with it. In a new one nobody has noted anything, and there the note of the one before goes along. */
function hasCome({ address, conversation }: Terminal, before: readonly Terminal[]): boolean {
  const was = before.find((one) => sameAddress(one.address, address));
  return conversation !== null && conversation.isNew !== true && !isIn(was, conversation.id);
}

type NoteOf = (agent: string, conversation: string) => string | null;
/** What was noted about its conversation. What stands at another terminal in the same one is the last word of the person. */
function notedOn(desk: Desk, terminal: Terminal, noteOf: NoteOf): string | null {
  const beside = everybody(desk).find((one) => !sameAddress(one.address, terminal.address) && areTogether(terminal, one));
  return beside === undefined ? noteOf(terminal.agent, terminal.conversation?.id ?? '') : beside.note ?? null;
}

/** The desk with what was noted about the conversations that its terminals have come to. */
export function withNotesOf(before: Desk, after: Desk, noteOf: NoteOf): Desk {
  const were = everybody(before);
  return everybody(after).filter((terminal) => hasCome(terminal, were)).reduce((desk, terminal) => {
    const { note = null, isNoteAhead = false } = terminal;
    const now = joined(isNoteAhead ? note : null, notedOn(desk, terminal, noteOf));
    return now === note && !isNoteAhead ? desk : atAll(desk, terminal, { note: now, ...(isNoteAhead ? { isNoteAhead: false } : {}) });
  }, after);
}
