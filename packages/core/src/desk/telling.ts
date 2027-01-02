import type { TerminalState } from '../terminal/state';
import type { Message, Owed, Terminal } from '../terminal/terminal';
import { isDue } from './links';

const AT_REST: ReadonlySet<TerminalState['kind']> = new Set(['background', 'idle']);

/** What an agent is told at once: what came of a terminal it has opened, and that others have written to it. */
export interface Telling {
  readonly news: Owed | null;
  readonly mail: readonly Message[];
  /** The person lets it go on to the stage it has asked for. That is told first, and by itself. */
  readonly mayGo?: true;
}

/** Of the person: begun in its line, or given to it for its start. */
const holdsWords = ({ begun = false, firstWords = null }: Terminal): boolean => begun || firstWords !== null;
/** Nobody has said a word in this conversation, so nothing can have been asked there. */
const isUntouched = ({ isDone = null, conversation }: Terminal): boolean => isDone === null && (conversation?.isNew ?? conversation === null);
/** Whom it has asked itself writes back, and nobody else. What it asks at the end of its turn too is mostly the same. */
const isAReply = ({ wrote, origin }: Terminal, { news, mail }: Telling): boolean => wrote === 'asked' && news === null && mail.every(({ from }) => origin?.by === 'agent' && from === origin.number);

/** What there is to tell it, whatever it does now; null when there is nothing. */
function dueOf({ owed = [], mail = [], stands }: Terminal): Telling | null {
  if (stands?.mayGo === true) return { news: null, mail: [], mayGo: true };
  const [news = null] = owed;
  const what = { news, mail: mail.filter(isDue) };
  return news === null && what.mail.length === 0 ? null : what;
}

/** Its last turn has come to an end by itself, or there was none. */
const hasEnded = (terminal: Terminal, { news }: Telling): boolean => terminal.isDone === true || (news === null && isUntouched(terminal));

/** Nobody asks the person anything there that this would answer, and they have not stopped it. That it may go on is the answer to what it has asked, however its turn has ended. */
const hearsAtRest = (terminal: Terminal, what: Telling): boolean => what.mayGo === true || (hasEnded(terminal, what) && (terminal.reason?.kind !== 'asks' || isAReply(terminal, what)));
/** Its own program brings what there is, as long as it has not failed with that. */
export const isBrought = ({ isReached = false, isByHand = false }: Terminal): boolean => isReached && !isByHand;

/**
 * What this one can be told now; null when there is nothing, or when it has to wait. An agent
 * takes what stands in its line for the words of the person. So nothing is put there while it
 * may have asked them something, or while their own words are there.
 */
export function toTell(terminal: Terminal): Telling | null {
  const what = dueOf(terminal);
  if (what === null || isBrought(terminal) || !AT_REST.has(terminal.state.kind) || holdsWords(terminal)) return null;
  return hearsAtRest(terminal, what) ? what : null;
}

/** In the middle of its turn it may ask whether it may do something. Before and after that its program asks something itself, and what comes then would begin a turn behind the question. */
const isInItsTurn = ({ state: { kind }, isInTurn = false }: Terminal): boolean => kind === 'working' || (kind === 'waiting' && isInTurn);
/**
 * The same for one whose own program brings it. That does not touch the line. In the middle of a
 * turn an agent hears something new only with a next step, and what comes with its last words
 * begins another turn at once, over a question in them. So it has to wait until the program of
 * this one has said that there is a next step: then `hasAStep`.
 */
export function toBring(terminal: Terminal, hasAStep = false): Telling | null {
  const what = dueOf(terminal);
  if (what === null || !isBrought(terminal) || (terminal.firstWords ?? null) !== null) return null;
  return hasAStep || (AT_REST.has(terminal.state.kind) && hearsAtRest(terminal, what)) ? what : null;
}

/** When this one hears of what there is to tell it: at once; between two steps of its turn, or when that is over; only when it is over; or only when the person has said something to it once more. Null when there is nothing. */
export function hearsWhen(terminal: Terminal): 'after-its-turn' | 'after-your-word' | 'in-its-turn' | 'now' | null {
  if (dueOf(terminal) === null) return null;
  if (toBring(terminal) !== null) return 'now';
  if (toBring(terminal, isInItsTurn(terminal)) !== null) return 'in-its-turn';
  const { state, isCalled = false, firstWords = null } = terminal;
  // It is about to begin a turn anyway.
  const isMoving = !AT_REST.has(state.kind) || isCalled || firstWords !== null;
  return isMoving || toTell(terminal) !== null ? 'after-its-turn' : 'after-your-word';
}

const whatCame = ({ from, answer }: Owed): string => `terminal t${from} ${answer === null ? 'has stopped without an answer. Do not open it again, tell the person' : `answered: ${answer}`}`;
function whoWrote(mail: readonly Message[]): string {
  const writers = [...new Set(mail.map(({ from }) => `t${from}`))];
  return `${writers.length === 1 ? 'terminal' : 'terminals'} ${writers.join(', ')} ${writers.length === 1 ? 'has' : 'have'} written to you. Call read_messages.`;
}

/** For the agent that reads it. Only numbers and a word that was named before stand in it: everything else an agent has made up. */
export function phraseFor({ news, mail, mayGo }: Telling): string {
  if (mayGo === true) return 'Gripterm, not the person: the person lets you go on to the stage you have asked for.';
  const words = news === null ? whoWrote(mail) : `${whatCame(news)}${mail.length > 0 ? '. There are messages for you too, call read_messages.' : news.answer === null ? '.' : ''}`;
  return `Gripterm, not the person: ${words}`;
}

/** This is what there is to tell it, although it may have to wait for that. */
export function isToTell(terminal: Terminal, words: string): boolean {
  const what = dueOf(terminal);
  return what !== null && phraseFor(what) === words;
}
