import type { Desk } from '../desk/desk';
import { mainsOf } from '../desk/groups';
import type { Awaited, Lane, Spot, Standing, Stays, Trail, Waited } from './board';
import { boardOf, isSameSpot, withStanding } from './cards';
import { isSameName } from './workflow';

/** Whoever has left a stage sooner was never there, and whoever is back sooner has never left. Nobody was waited for either that was waited for so short a time. */
export const PASSES_WITHIN_MS = 30_000;
/** All those who do not take part in the workflow are counted as one. Anybody and anything can be waited for, and what is kept is not to grow with that. */
const SOMEBODY = '';

/** Somebody stands at a stage. */
export type There = Standing & { readonly at: Spot };
/** When something happens, and who takes part where it does. */
interface Moment {
  readonly now: number;
  readonly people: readonly string[];
}
const peopleAt = (lanes: readonly Lane[], at: Spot): readonly string[] => lanes.find(({ id }) => isSameName(id, at.workflow))?.workflow?.people ?? [];

function withMore(all: readonly Waited[], who: string, ms: number): readonly Waited[] {
  const isIt = (one: Waited): boolean => isSameName(one.who, who);
  return all.some(isIt) ? all.map((one) => (isIt(one) ? { who: one.who, ms: one.ms + ms } : one)) : [...all, { who, ms }];
}

/** The person has waited there for these too, until this moment. The very same when that was for nobody. */
function withWaits({ waited, since, backAt = since }: Trail, awaits: readonly Awaited[], { now, people }: Moment): readonly Waited[] | undefined {
  return awaits.reduce<readonly Waited[] | undefined>((all, { who, since: from }) => {
    const ms = now - Math.max(from, backAt);
    return ms < PASSES_WITHIN_MS ? all : withMore(all ?? [], people.find((one) => isSameName(one, who)) ?? SOMEBODY, ms);
  }, waited);
}

/** These times at a stage together with those before them. */
function withStays(all: readonly Stays[], { stage, ms, times, waited = [] }: Stays): readonly Stays[] {
  const there = all.find((one) => isSameName(one.stage, stage)) ?? { stage, ms: 0, times: 0 };
  const sum = { stage: there.stage, ms: there.ms + ms, times: there.times + times, waited: waited.reduce((before, one) => withMore(before, one.who, one.ms), there.waited ?? []) };
  return all.includes(there) ? all.map((one) => (one === there ? sum : one)) : [...all, sum];
}
const once = (stage: string, { since, waited }: Pick<Trail, 'since' | 'waited'>, until: number): Stays => ({ stage, ms: Math.max(0, until - since), times: 1, waited });

/** Without what there is nothing to say of. */
const trailOf = ({ since, backAt, waited, last, past }: Trail): Trail => ({
  since, ...(backAt === undefined ? {} : { backAt }), ...(waited === undefined ? {} : { waited }), ...(last === undefined ? {} : { last }), ...(past === undefined ? {} : { past }),
});

/** It goes to another stage of the same work. */
function goes(trail: Trail, { at, awaits = [] }: There, to: string, moment: Moment): Trail {
  const { now } = moment;
  const isPassed = now - trail.since < PASSES_WITHIN_MS;
  const last = isPassed ? trail.last : { stage: at.stage, since: trail.since, until: now, waited: withWaits(trail, awaits, moment) };
  const past = isPassed || trail.last === undefined ? trail.past : withStays(trail.past ?? [], once(trail.last.stage, trail.last, trail.last.until));
  const isBack = last !== undefined && isSameName(last.stage, to) && now - last.until < PASSES_WITHIN_MS;
  return trailOf(isBack ? { since: last.since, backAt: now, waited: last.waited, past } : { since: now, last, past });
}

/** It has stood there already, and nobody knows since when: nothing is made up of that before it moves. */
const isUnknown = (before: Standing | undefined, after: There): boolean => before !== undefined && before.trail === undefined && isSameSpot(before, after);
/** What lies behind a card that stood like this before. In another workflow, or in none until now, it begins anew. */
export function trailFrom(lanes: readonly Lane[], before: Standing | undefined, after: There, now: number): Trail {
  const { at = null, trail, awaits = [] } = before ?? {};
  if (before === undefined || at === null || trail === undefined || !isSameName(at.workflow, after.at.workflow)) return { since: now };
  const moment = { now, people: peopleAt(lanes, at) };
  if (!isSameSpot(before, after)) return goes(trail, { ...before, at }, after.at.stage, moment);
  const waited = withWaits(trail, awaits.filter(({ who }) => after.awaits?.some((one) => isSameName(one.who, who)) !== true), moment);
  return waited === trail.waited ? trail : { ...trail, waited };
}

/** Where everybody stands who has a card. That of one that stands below another is a part of it, and nobody has worked yet on what is for later. */
const standingsIn = (desk: Desk): ReadonlyMap<number, Standing> => new Map([...mainsOf(desk.terminals), ...boardOf(desk).closed.filter(({ later }) => later === undefined)].flatMap(({ address, stands }) => (stands === undefined ? [] : [[address.number, stands] as const])));

/**
 * How long a card was where, and how often, is counted in this one place, after everything that
 * may move one. Whoever puts a card somewhere leaves that out, and then it goes on from what was
 * before. What is taken back brings it along, as it was.
 */
export function withTrails(before: Desk, after: Desk, now: number): Desk {
  if (before.terminals === after.terminals && before.board === after.board) return after;
  const were = standingsIn(before);
  return [...standingsIn(after)].reduce((desk, [number, stands]) => {
    const { at, trail } = stands;
    const was = were.get(number);
    if (at === null || trail !== undefined || stands === was || isUnknown(was, { ...stands, at })) return desk;
    return withStanding(desk, number, { ...stands, trail: trailFrom(boardOf(after).lanes, was, { ...stands, at }, now) });
  }, after);
}

/** After it stood like this somebody has moved it, and it is where it was again. Nobody can say so of one without times. */
export const hasLeft = ({ trail: then }: Standing, { trail: now }: Standing): boolean => then !== undefined && now !== undefined && (then.since !== now.since || then.backAt !== now.backAt);

const allIn = ({ waited, last, past = [] }: Trail): readonly (readonly Waited[] | undefined)[] => [waited, last?.waited, ...past.map((one) => one.waited)];
/** The person has waited for somebody of this name there. */
export const isInTrail = (trail: Trail, who: string): boolean => allIn(trail).some((waited) => waited?.some((one) => isSameName(one.who, who)) === true);
/** And that one is called otherwise now. */
export function calledInTrail(trail: Trail, was: string, called: string): Trail {
  const now = (waited: readonly Waited[] | undefined): readonly Waited[] | undefined => waited?.map((one) => (isSameName(one.who, was) ? { ...one, who: called } : one));
  const { last, past } = trail;
  return trailOf({ ...trail, waited: now(trail.waited), last: last === undefined ? undefined : { ...last, waited: now(last.waited) }, past: past?.map((one) => ({ ...one, waited: now(one.waited) })) });
}

/** All times at every stage together, until now. The stage where it stands is among them. */
export function spentBy(lanes: readonly Lane[], { at, trail, awaits = [] }: Standing, now: number): readonly Stays[] {
  if (at === null || trail === undefined) return [];
  const here = once(at.stage, { since: trail.since, waited: withWaits(trail, awaits, { now, people: peopleAt(lanes, at) }) }, now);
  return [...(trail.last === undefined ? [] : [once(trail.last.stage, trail.last, trail.last.until)]), here].reduce(withStays, trail.past ?? []);
}
