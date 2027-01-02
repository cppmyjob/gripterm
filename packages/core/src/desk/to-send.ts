import { LONGEST_LINE } from '../board/workflow';
import type { Deed } from '../command/command';
import type { TerminalState } from '../terminal/state';
import type { Terminal, ToSend } from '../terminal/terminal';
import { type Desk, change } from './desk';
import { type Outcome, done, refused } from './outcome';
import type { NewsOfTurns } from './turns';

export const NOTHING_RUNS = 'Nothing is running here. Start it again first.';
const ON_THEIR_WAY = 'These words are on their way to the agent already.';
const NONE_WAIT = 'No words wait here any more.';
/** Whatever is put into the line of one that asks may be taken for the answer. */
const TAKES_NOTHING: Readonly<Partial<Record<TerminalState['kind'], string>>> = {
  stopped: NOTHING_RUNS,
  starting: 'The agent is only starting. Wait a moment.',
  waiting: 'The agent asks something. Answer it in its terminal first.',
  unclear: 'Nobody can say what the agent is doing now. Have a look at its terminal.',
};
const whyNotNow = ({ state: { kind } }: Terminal, send: boolean): string | null => TAKES_NOTHING[kind] ?? (send && kind === 'working' ? 'The agent is still working. Send it when its turn is over.' : null);

/** What has to come before words of the person that wait for their agent: something that comes by itself or that they do there; or a word of theirs, because nobody knows whether they still mean it. */
export type ComesFirst = Exclude<ToSend['end'], 'unread' | undefined> | 'its-start' | 'its-turn' | 'not-taken' | 'your-answer' | 'your-line';
const BY_STATE: Readonly<Partial<Record<TerminalState['kind'], ComesFirst>>> = { starting: 'its-turn', stopped: 'its-start', unclear: 'its-turn', waiting: 'your-answer', working: 'its-turn' };

/** Something has gone there before and begins a turn in a moment, or is to go there first. */
const isToBegin = ({ firstWords = null, answered = null, isCalled = false, stands }: Terminal): boolean => firstWords !== null || answered !== null || isCalled || stands?.mayGo === true;
/** What stands between an agent and any words of the person; null when it would hear them at once. */
function standsBefore(terminal: Terminal): ComesFirst | null {
  const byState = BY_STATE[terminal.state.kind];
  if (byState !== undefined) return byState;
  if (isToBegin(terminal)) return 'its-turn';
  return terminal.begun === true ? 'your-line' : null;
}

/** What the words of the person wait for there; null when they can go now. What its line has not taken stands there maybe, so they have a look first. */
export function comesFirst(terminal: Terminal): ComesFirst | null {
  const before = standsBefore(terminal);
  const { end, refused: why } = terminal.toSend ?? {};
  if (before !== null || why !== undefined) return before ?? 'not-taken';
  return end === 'unread' ? 'its-turn' : end ?? null;
}

/** They go when the agent can hear them. One at a time waits for that: nobody would know any more what comes when. */
const wait = (desk: Desk, { address, toSend = null }: Terminal, words: ToSend): Outcome => (toSend === null ? done(change(desk, address, { toSend: words })) : refused('Your last words still wait. Take them back first.'));

/** A whole page goes at once, and more of it belongs into a file. */
const LONGEST_MESSAGE = 8000;
/** Why this is no line of text that could stand there, or no message of many lines; null when it is one. A sign that is a key would do something there. */
function whyNoText({ text, send, remarks }: Extract<Deed, { kind: 'put' }>): string | null {
  if (remarks !== undefined) {
    const more = text.length - LONGEST_MESSAGE;
    if (more > 0) return `These notes have ${more} signs too many for one message. Make them shorter, or send some of them first.`;
    return /^\s*$|[^\P{Cc}\n]/u.test(text) ? 'These notes have signs in them that are keys. Take them away.' : null;
  }
  if (/^\s*$|\p{Cc}/u.test(text)) return 'Only a line of text can be put there.';
  return send && text.length > LONGEST_LINE ? `At most ${LONGEST_LINE} signs can be sent from here. Write longer ones in the terminal.` : null;
}

/** Whoever says what the words are means that they may wait. Without that they go now, or not at all. */
function put(desk: Desk, terminal: Terminal, deed: Extract<Deed, { kind: 'put' }>): Outcome {
  const { text, send, waits, remarks } = deed;
  const { address } = terminal;
  const of = send ? waits : undefined;
  const why = (of === undefined ? whyNotNow(terminal, send) : null) ?? whyNoText(deed);
  if (why !== null) return refused(why);
  const about = remarks === undefined ? {} : { remarks };
  return of === undefined || standsBefore(terminal) === null ? done(desk, { kind: 'put', terminal: address, text, send, ...about }) : wait(desk, terminal, { text, of, ...about });
}

/** What waits there goes now, whatever has come of the turn it has waited for. */
function sendNow(desk: Desk, terminal: Terminal): Outcome {
  const { address, toSend = null } = terminal;
  if (toSend === null) return refused(NONE_WAIT);
  const why = toSend.isLeaving === true ? ON_THEIR_WAY : whyNotNow(terminal, true);
  const { text, remarks } = toSend;
  return why === null ? done(desk, { kind: 'put', terminal: address, text, send: true, ...(remarks === undefined ? {} : { remarks }) }) : refused(why);
}

/** As long as they have not begun to go. */
function takeBack(desk: Desk, { address, toSend = null }: Terminal): Outcome {
  if (toSend === null || toSend.isLeaving === true) return refused(toSend === null ? NONE_WAIT : ON_THEIR_WAY);
  return done(change(desk, address, { toSend: null }));
}

type AboutWords = Extract<Deed, { kind: 'put' | 'send-words-now' | 'take-words-back' }>;
export const isAboutWords = (deed: Deed): deed is AboutWords => deed.kind === 'put' || deed.kind === 'send-words-now' || deed.kind === 'take-words-back';
/** What the person does with words for the agent in this terminal. */
export function obeyWords(desk: Desk, terminal: Terminal, deed: AboutWords): Outcome {
  switch (deed.kind) {
    case 'put': return put(desk, terminal, deed);
    case 'send-words-now': return sendNow(desk, terminal);
    case 'take-words-back': return takeBack(desk, terminal);
  }
}

/** What has come of words that were sent. Whoever has sent them at once hears that another way: here it is of those that have waited. */
export type NewsOfWords =
  /** They go into the line of the agent now. */
  | { readonly kind: 'words-leave'; readonly text: string }
  /** They have left it again, so the agent has them. */
  | { readonly kind: 'words-sent'; readonly text: string }
  /** They have not, and this is why. */
  | { readonly kind: 'words-stay'; readonly text: string; readonly why: string };
export function learnWords(desk: Desk, { address, toSend }: Terminal, news: NewsOfWords): Desk {
  if (toSend?.text !== news.text) return desk;
  const { text, of, remarks, end } = toSend;
  const waiting: ToSend = { text, of, ...(remarks === undefined ? {} : { remarks }), ...(end === undefined ? {} : { end }) };
  switch (news.kind) {
    case 'words-leave': return change(desk, address, { toSend: { ...waiting, isLeaving: true } });
    case 'words-sent': return change(desk, address, { toSend: null });
    case 'words-stay': return change(desk, address, { toSend: { ...waiting, refused: news.why } });
  }
}

type Over = Extract<NewsOfTurns, { kind: 'turn-over' }>;
const BY_HOW: Readonly<Partial<Record<Over['how'], ToSend['end']>>> = { nothing: 'unread', question: 'asked', stopped: 'stopped' };
/** How a turn has ended that is no good moment for words that were sent before. */
function endOf({ how, isHidden, isCovered, isRefused }: Over): ToSend['end'] {
  if (isRefused === true) return 'refused';
  return isHidden === true || isCovered === true ? 'out-of-sight' : BY_HOW[how];
}
const withEnd = ({ end: before, ...rest }: ToSend, end: ToSend['end']): Partial<Terminal> => (end === before ? {} : { toSend: { ...rest, ...(end === undefined ? {} : { end }) } });
/** The turn is over whose end they have waited for. */
export const whenOver = ({ toSend }: Terminal, news: NewsOfTurns): Partial<Terminal> => (toSend && news.kind === 'turn-over' && news.how !== 'shortened' ? withEnd(toSend, endOf(news)) : {});
/** Its program has ended. What was asked there is asked still, and how the last turn has ended nobody reads any more. */
export const whenGone = ({ toSend }: Terminal): Partial<Terminal> => (toSend?.end === 'unread' ? withEnd(toSend, 'out-of-sight') : {});

/** The person has words for it that it has not worked on yet: it is to begin with them, or they wait, or have just gone. */
export const hasWordsFor = ({ firstWords = null, answered = null, toSend = null }: Terminal): boolean => [firstWords, answered, toSend].some((one) => one !== null);
/** They are not sent any more. */
export const withoutWords = ({ toSend = null }: Terminal): Partial<Terminal> => (toSend === null ? {} : { toSend: null });
