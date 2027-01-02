import { type TerminalState, reasonShown } from '@gripterm/core';
import type { AwaitedView, ReasonView, TerminalView } from '@gripterm/protocol';

const SECOND = 1000;
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
/** A state that has just begun would only flicker with its seconds. */
const JUST_NOW = 5000;

const UNITS = [[DAY, 'd'], [HOUR, 'h'], [MINUTE, 'min'], [SECOND, 's']] as const;

/** Short enough for a list, and never more exact than somebody needs. */
export function howLong(ms: number): string {
  const [length, name] = UNITS.find(([unit]) => ms >= unit) ?? [SECOND, 's'];
  return ms < JUST_NOW ? 'now' : `${Math.floor(ms / length)} ${name}`;
}

/** Nobody counts the days of something that is older. */
const OLD = 2_592_000_000;

/** How long ago something was, or on which day. */
export const when = (at: number, now: number): string => (now - at < OLD ? howLong(now - at) : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }));

function wordsForTheEnd({ code, why }: Extract<TerminalState, { kind: 'stopped' }>): string {
  if (why !== null) return 'did not start';
  return code === null || code === 0 ? 'ended' : `ended with code ${code}`;
}

/** What a person reads next to the name of a terminal. */
export function wordsFor(state: TerminalState): string {
  switch (state.kind) {
    case 'starting': return 'starting';
    case 'working': return 'working';
    case 'waiting': return state.about === null ? 'waits for you' : `waits for you: ${state.about}`;
    case 'idle': return 'free';
    case 'background': return 'command still running';
    case 'unclear': return 'unclear, have a look';
    case 'stopped': return wordsForTheEnd(state);
  }
}

const WHY: Readonly<Record<Exclude<ReasonView['kind'], 'ready'>, string>> = { asks: 'asks you', 'writes-on': 'asks you', unseen: 'not seen yet', 'cut-off': 'was cut off at work', 'command-cut-off': 'its command was cut off' };

/** By the calendar: also what was asked shortly before midnight was asked yesterday. */
function isYesterday(at: number, now: number): boolean {
  const day = new Date(now);
  day.setDate(day.getDate() - 1);
  return new Date(at).toDateString() === day.toDateString();
}

/** The long ones as they stand in a row they share with a name. */
const IN_ONE_ROW: Readonly<Record<string, string>> = {
  'unclear, have a look': 'unclear', 'was cut off at work': 'was cut off', 'its command was cut off': 'command cut off',
  'asked you yesterday': 'asked yesterday', 'asked you earlier': 'asked earlier',
};
export const inOneRow = (word: string): string => IN_ONE_ROW[word] ?? word;

/** Of what it was started with. The person may have changed it there since, and nobody looks after that before the next start. */
export const startedWith = ({ works }: Pick<TerminalView, 'works'>): string => (works === null ? '' : `Started with ${works}`);

type ToHear = Pick<TerminalView, 'forMs' | 'hears' | 'mail' | 'mayGo' | 'owed' | 'state'>;
type WhenHeard = NonNullable<TerminalView['hears']> | 'after-its-start' | 'now';
const WHEN: Readonly<Record<WhenHeard, string>> = {
  'now': 'Its agent hears of it in a moment',
  'in-its-turn': 'Its agent hears of it between two steps of its work, or when its turn is over',
  'after-its-turn': 'Its agent hears of it when its turn is over',
  'after-your-word': 'You have stopped its agent, it has asked you something, or your own words are begun in its line. It hears of this after your next word to it',
  'after-its-start': 'Its agent has ended, and hears of it when it is started again',
};
const ON_ITS_WAY = ['on its way', 'on their way'] as const;
const UNTIL: Readonly<Record<WhenHeard, readonly [one: string, several: string]>> = {
  'now': ON_ITS_WAY,
  'in-its-turn': ON_ITS_WAY,
  'after-its-turn': ON_ITS_WAY,
  'after-your-word': ['waits for your next word', 'wait for your next word'],
  'after-its-start': ['waits until it goes on', 'wait until it goes on'],
};

/** Of a turn that has only just come to an end nobody has read yet how. */
function whenHeard({ hears, state, forMs }: ToHear, passed: number): WhenHeard {
  if (state.kind === 'stopped') return 'after-its-start';
  if (hears !== 'after-your-word') return hears ?? 'now';
  return forMs + passed >= JUST_NOW ? hears : 'after-its-turn';
}
/** When this one hears of what others have to say to it. */
export const whenItHears = (terminal: ToHear, passed: number): string => WHEN[whenHeard(terminal, passed)];

const NAMES = new Intl.ListFormat('en');
const many = (count: number, what: string): readonly string[] => (count === 0 ? [] : [`${count} ${what}${count === 1 ? '' : 's'}`]);
/** What others have to say to this one, for the list, and that the person lets it go on; null when there is nothing. That one of them has stopped without an answer is a message too. */
export function toHear(terminal: ToHear, passed: number): string | null {
  const { owed, mail, hears, mayGo = false } = terminal;
  const [messages, answers] = [owed.length + mail.length, owed.filter(({ answer }) => answer !== null).length];
  const all = messages + (mayGo ? 1 : 0);
  const [one, several] = UNTIL[whenHeard(terminal, passed)];
  return hears === null ? null : `${NAMES.format([...(mayGo ? ['\u201CAllow\u201D'] : []), ...many(answers, 'answer'), ...many(messages - answers, 'message')])} ${all === 1 ? one : several}`;
}

/** Two rows of the list take that much. */
const MOST_OF_WORDS = 70;
const HEARS_IT_NOW = 'Its agent hears this in the turn that is under way';
/** What another agent has said to this one, for the list, as long as the turn goes on in which it has come; null when there is nothing. */
export function hasHeard({ brought }: Pick<TerminalView, 'brought'>): { readonly words: string; readonly title: string } | null {
  if (brought === undefined) return null;
  const { name, words } = brought;
  const all = words.replaceAll(/\s+/gu, ' ').trim();
  return { words: `${name} has written: ${all.length > MOST_OF_WORDS ? `${all.slice(0, MOST_OF_WORDS).trimEnd()}\u2026` : all}`, title: `${HEARS_IT_NOW}:\n\n${words}` };
}

/** It was opened for some work, and that is done. */
export const FINISHED = 'finished';
type Said = Pick<TerminalView, 'forMs' | 'reason' | 'state'> & Partial<Pick<TerminalView, 'canGo' | 'turn' | 'waitsForIts'>>;

export const namesOf = (awaits: readonly AwaitedView[]): string => NAMES.format(awaits.map(({ who }) => who));

/** What the agent says of itself, in one word. Whether it works or a command it has left behind makes no difference to somebody who waits for the end. */
function wordOf({ state, canGo = false, waitsForIts = false }: Said, isAskedBelow: boolean): string {
  if (state.kind === 'background') return 'working';
  if (waitsForIts) return 'waits for its agents';
  if (state.kind === 'idle' && canGo) return FINISHED;
  return wordsFor(state.kind === 'waiting' && isAskedBelow ? { ...state, about: null } : state);
}

/** Why the person should come there, in a few words. It has been so for `ms`. */
function whyOf({ kind, isEarlier, stage }: ReasonView, ms: number, now: number): string {
  if (kind === 'ready') return `ready for ${stage ?? 'the next stage'}`;
  if (kind !== 'asks' || !isEarlier) return WHY[kind];
  return isYesterday(now - ms, now) ? 'asked you yesterday' : 'asked you earlier';
}

/** What stands beside a name: whom the person waits for there, why they should come, or what the agent says of itself; and for how long that has been so. What it asks may stand below that, and then it is not said twice. */
export function inWords(terminal: Said, { now, passed }: { readonly now: number; readonly passed: number }, isAskedBelow = false): { readonly word: string; readonly time: string } {
  const { turn = null } = terminal;
  if (turn !== null) return { word: `waits for ${namesOf(turn)}`, time: howLong(Math.max(...turn.map(({ forMs }) => forMs)) + passed) };
  const why = reasonShown(terminal);
  const ms = (why?.forMs ?? terminal.forMs) + passed;
  return { word: why === null ? wordOf(terminal, isAskedBelow) : whyOf(why, ms, now), time: howLong(ms) };
}
