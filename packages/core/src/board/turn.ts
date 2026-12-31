import { groupOf } from '../desk/groups';
import { whyCome } from '../desk/messages';
import { type Reason, reasonShown } from '../terminal/reason';
import type { Terminal } from '../terminal/terminal';
import type { Awaited, Standing } from './board';
import { LONGEST_NAME, isSameName, oneLine } from './workflow';

/** Whom or what the person waits for, as they have written it. Whoever takes part in the workflow is called as that calls them. */
export function asWho(text: string, people: readonly string[]): { readonly who: string } | { readonly refused: string } {
  const read = oneLine(text, 'What it waits for', LONGEST_NAME);
  if ('refused' in read) return read;
  if (read.words === '') return { refused: 'Say whom or what it waits for.' };
  return { who: people.find((one) => isSameName(one, read.words)) ?? read.words };
}

const isFor = (who: string) => (one: Awaited): boolean => isSameName(one.who, who);
/** With nobody to wait for nothing is passed on either. */
const waiting = ({ at }: Standing, awaits: readonly Awaited[], passedAt: number): Standing => (awaits.length === 0 ? { at } : { at, awaits, passedAt });

/** The person waits for this one too from now on. All that was said there until now waits for them, also when that is not the first time. */
export function waitingFor(stands: Standing, who: string, now: number): Standing {
  const { awaits = [] } = stands;
  return waiting(stands, awaits.some(isFor(who)) ? awaits : [...awaits, { who, since: now }], now);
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
  if (first !== undefined && isFor(who)(first)) return stands;
  return waiting(stands, [awaits.find(isFor(who)) ?? { who, since: now }, ...others.filter((one) => !isFor(who)(one))], now);
}

/** Nobody has put it anywhere, and nobody is waited for there. */
export const standsNowhere = ({ stands }: Pick<Terminal, 'stands'>): boolean => stands === undefined || (stands.at === null && stands.awaits === undefined);

/** What an agent asks or says may wait for somebody else. What Gripterm asks itself may not, and neither may work that was cut off. */
const PASSES: ReadonlySet<Reason['kind'] | undefined> = new Set(['asks', 'unseen']);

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
export function turnOf(terminals: readonly Terminal[], terminal: Terminal): readonly Awaited[] | null {
  const [first] = groupOf(terminals, terminal);
  const stands = first?.stands;
  if (stands?.awaits === undefined) return null;
  const why = whyCome(terminals, terminal);
  const isTheirs = why?.kind !== 'writes-on' && (isPassedOn(stands, terminal, why) || (first === terminal && isFree(terminal, why)));
  return isTheirs ? stands.awaits : null;
}
