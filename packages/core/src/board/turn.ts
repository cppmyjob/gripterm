import { asWords } from '../command/first-words';
import type { Desk } from '../desk/desk';
import { groupOf } from '../desk/groups';
import { whyCome } from '../desk/messages';
import { type Reason, reasonShown } from '../terminal/reason';
import type { Terminal } from '../terminal/terminal';
import type { Awaited, Standing } from './board';
import { ofItsOwn } from './cards';
import { LONGEST_NAME, isSameName, oneLine } from './workflow';

/** Whom or what the person waits for, as they have written it. Whoever takes part in the workflow is called as that calls them. */
export function asWho(text: string, people: readonly string[]): { readonly who: string } | { readonly refused: string } {
  const read = oneLine(text, 'What it waits for', LONGEST_NAME);
  if ('refused' in read) return read;
  if (read.words === '') return { refused: 'Say whom or what it waits for.' };
  return { who: people.find((one) => isSameName(one, read.words)) ?? read.words };
}

const isFor = (who: string) => (one: Awaited): boolean => isSameName(one.who, who);
/** The person has named this one, and not the agent there. */
const isOfThePerson = ({ by }: Awaited): boolean => by === undefined;
/** What was said is passed on only to somebody the person has named. What its agent has asked for or may do is as it was. */
function waiting(stands: Standing, awaits: readonly Awaited[], passedAt: number): Standing {
  const { at, wish, mayGo } = stands;
  return { at, ...ofItsOwn(stands), ...(awaits.length === 0 ? {} : { awaits }), ...(awaits.some(isOfThePerson) ? { passedAt } : {}), ...(wish === undefined ? {} : { wish }), ...(mayGo === undefined ? {} : { mayGo }) };
}
/** From now on it is the person who waits for this one. Somebody may have been waited for already. */
function theirs(awaits: readonly Awaited[], who: string, now: number): Awaited {
  const there = awaits.find(isFor(who));
  return { who: there?.who ?? who, since: there?.since ?? now };
}

/** The person waits for this one too from now on. All that was said there until now waits for them, also when that is not the first time. */
export function waitingFor(stands: Standing, who: string, now: number): Standing {
  const { awaits = [] } = stands;
  if (awaits.some((one) => isOfThePerson(one) && isFor(who)(one))) return waiting(stands, awaits, now);
  return waiting(stands, [...awaits.filter(isOfThePerson), theirs(awaits, who, now), ...awaits.filter((one) => !isOfThePerson(one) && !isFor(who)(one))], now);
}

/** Nobody waits for this one any more. */
export function notWaitingFor(stands: Standing, who: string): Standing {
  const { awaits = [], passedAt = 0 } = stands;
  return waiting(stands, awaits.filter((one) => !isFor(who)(one)), passedAt);
}

/** The card goes from the column of the one it has stood with to that of this one. Null is the column of the person: then nobody is waited for. */
export function handedTo(stands: Standing, who: string | null, now: number): Standing {
  const { awaits = [] } = stands;
  if (who === null) return waiting(stands, [], now);
  const [first, ...others] = awaits;
  if (first !== undefined && isOfThePerson(first) && isFor(who)(first)) return stands;
  return waiting(stands, [theirs(awaits, who, now), ...others.filter((one) => !isFor(who)(one))], now);
}

const seen = (text: string): string => { const read = asWords(text); return 'words' in read ? read.words : ''; };
/** An agent that names these means the person, or nobody. */
const NOBODY_ELSE = /^(?:(?:the )?(?:human|me|person|user|you)|n\/?a|nil|no[ -]?(?:body|one)|none|nothing|null|[-\u2013\u2014.]+)$/iu;
/** Whom an agent has named: bare words, cut where a name ends. Null when it means the person, or nobody. */
export function namedIn(text: string, people: readonly string[]): string | null {
  const words = seen(seen(text).replaceAll(/\s+/gu, ' ').slice(0, LONGEST_NAME));
  return words === '' || NOBODY_ELSE.test(words) ? null : people.find((one) => isSameName(one, words)) ?? words;
}
/** Its agent says whom it waits for now, and null is nobody. Those the person waits for stay, and stand before that one. */
export function namedByAgent(stands: Standing, who: string | null, now: number): Standing {
  const { awaits = [], passedAt = 0 } = stands;
  const before = awaits.filter(isOfThePerson);
  if (who === null || before.some(isFor(who))) return waiting(stands, before, passedAt);
  return waiting(stands, [...before, awaits.find(isFor(who)) ?? { who, since: now, by: 'agent' }], passedAt);
}

/** Nobody has put it anywhere, and nobody is waited for there. */
export const standsNowhere = ({ stands }: Pick<Terminal, 'stands'>): boolean => stands === undefined || (stands.at === null && stands.awaits === undefined);

/** What an agent asks or says may wait for somebody else. What Gripterm asks itself may not, and neither may work that was cut off. */
const PASSES: ReadonlySet<Reason['kind'] | undefined> = new Set(['asks', 'ready', 'unseen']);

/** Since when that stands there what the person would have to come for; null when nothing does that somebody else could have. */
function saidSince({ state, since, asked }: Terminal, why: Reason | null): number | null {
  if (why !== null) return PASSES.has(why.kind) ? why.since : null;
  return state.kind === 'waiting' ? asked ?? since : null;
}

const isFree = ({ state }: Terminal, reason: Reason | null): boolean => state.kind === 'idle' && reason === null;
/** The person had turned to them after that was said. */
function isPassedOn({ passedAt = -Infinity }: Standing, terminal: Terminal, reason: Reason | null): boolean {
  const at = saidSince(terminal, reasonShown({ state: terminal.state, reason }));
  return at !== null && at <= passedAt;
}

/**
 * Those who have the turn there instead of the person: nothing in it calls, and in the list stands
 * whom it waits for. Null when the agent works, when it has said something new since the person has
 * turned to them, and when nobody is waited for. Whoever stands below another one waits for the same
 * ones, but only with what they have said.
 */
export function turnOf(desk: Pick<Desk, 'board' | 'terminals'>, terminal: Terminal): readonly Awaited[] | null {
  const [first] = groupOf(desk.terminals, terminal);
  const stands = first?.stands;
  if (stands?.awaits === undefined) return null;
  const why = whyCome(desk, terminal);
  const isTheirs = why?.kind !== 'writes-on' && (isPassedOn(stands, terminal, why) || (first === terminal && isFree(terminal, why)));
  return isTheirs ? stands.awaits : null;
}
