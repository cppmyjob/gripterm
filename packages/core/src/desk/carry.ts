import type { Address } from '../terminal/address';
import type { Message, Terminal } from '../terminal/terminal';
import { type Desk, change } from './desk';
import { beginsWithIt } from './owed';
import { type Telling, isBrought, toBring } from './telling';

/** What the program of an agent is to do for others, or for the agent itself. */
export type Order =
  /** It brings the words of its own agent to the one they are for. */
  | { readonly kind: 'send'; readonly by: Address; readonly message: Message }
  /** It tells its own agent what Gripterm has to say to it. */
  | { readonly kind: 'submit'; readonly by: Address; readonly what: Telling };

const isBroughtFrom = (desk: Desk, number: number): boolean => desk.terminals.some((one) => one.address.number === number && isBrought(one));

/**
 * What goes to the agent in this terminal next by the programs of agents; null when there is
 * nothing, or when it has to wait. `hasAStep` when its program says that in the middle of a turn
 * it can hear something now. One after the other, and first what others have written
 * before they have answered. Words are brought by the program of whoever has written them: then
 * the agent hears that they come from another one. Where that cannot do it the agent is only
 * told that somebody has written, and gets the words itself.
 */
export function orderFor(desk: Desk, terminal: Terminal, hasAStep = false): Order | null {
  const what = toBring(terminal, hasAStep);
  if (what === null) return null;
  const message = what.mayGo === true ? undefined : what.mail.find(({ from }) => isBroughtFrom(desk, from));
  if (message === undefined) return { kind: 'submit', by: terminal.address, what };
  const by = desk.terminals.find(({ address }) => address.number === message.from)?.address ?? terminal.address;
  return { kind: 'send', by, message };
}

/** The words themselves, and a last line by which the agent knows how to answer. No two of them are the same: the program of an agent passes over one that is. */
export function wordsOf({ from, text }: Message, { number, isFromTheOpener }: { readonly number: number; readonly isFromTheOpener: boolean }): string {
  return `${text}\n\n(Message ${number} from t${from} in Gripterm. To answer call send_message of gripterm${isFromTheOpener ? '' : ` with to "t${from}"`}.)`;
}

/** Its words are there. A turn begins with them, or they are heard in the one that is under way: `isInItsTurn`. */
export function withBrought(desk: Desk, terminal: Terminal, { message, now, isInItsTurn = false }: { readonly message: Message; readonly now: number; readonly isInItsTurn?: boolean }): Desk {
  const { address, mail = [], answers, origin } = terminal;
  const mayAnswerIt = answers !== undefined && origin?.by === 'agent' && origin.number === message.from;
  return change(desk, address, { mail: mail.filter((one) => one !== message), brought: { from: message.from, text: message.text, since: now }, ...(mayAnswerIt ? { hasOneMore: true } : {}), ...beginsWithIt(terminal, isInItsTurn) });
}
