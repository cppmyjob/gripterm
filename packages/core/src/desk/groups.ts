import { type Address, sameAddress } from '../terminal/address';

/** Somebody in the list. Those with the same number in `group` stand one below the other, and the first of them is the one the others belong to. */
export interface Grouped {
  readonly address: Address;
  /** Left out, or null, by whoever has never stood in one. */
  readonly group?: number | null;
}

const groupOfOne = ({ group = null }: Grouped): number | null => group;
const indexOf = (listed: readonly Grouped[], address: Address): number => listed.findIndex((one) => sameAddress(one.address, address));

/** Everybody in the group of this one, from the top. Whoever stands alone is one by themselves, and one that is not in the list finds its group there without it. */
export function groupOf<One extends Grouped>(listed: readonly One[], one: Grouped): readonly One[] {
  const group = groupOfOne(one);
  return listed.filter((other) => sameAddress(other.address, one.address) || (group !== null && groupOfOne(other) === group));
}

/** The first of the group of this one. */
const mainOf = <One extends Grouped>(listed: readonly One[], one: One): One => groupOf(listed, one)[0] ?? one;

/** It belongs to another one, who stands above it. */
export const isUnder = (listed: readonly Grouped[], one: Grouped): boolean => !sameAddress(mainOf(listed, one).address, one.address);

/** Whoever stands alone, and the first of each group. */
export const mainsOf = <One extends Grouped>(listed: readonly One[]): readonly One[] => listed.filter((one) => !isUnder(listed, one));

/** A new one goes to the end of the group of `opener`, whoever in it that is. Where there is none it begins with the two of them. */
export function withUnder<One extends Grouped>(listed: readonly One[], opener: One, fresh: One): readonly One[] {
  const group = groupOfOne(opener) ?? opener.address.number;
  const inGroup = listed.map((one) => (sameAddress(one.address, opener.address) ? { ...one, group } : one));
  const last = inGroup.findLastIndex((one) => groupOfOne(one) === group);
  return inGroup.toSpliced(last + 1, 0, { ...fresh, group });
}

/** All of its group goes along with the first, to a place between the groups. */
function movedWithGroup<One extends Grouped>(listed: readonly One[], one: One, before: Address | null): readonly One[] | null {
  const own = groupOf(listed, one);
  if (before !== null && indexOf(own, before) !== -1) return listed;
  const others = listed.filter((other) => !own.includes(other));
  if (before === null) return [...others, ...own];
  const next = others[indexOf(others, before)];
  return next === undefined ? null : others.toSpliced(others.indexOf(mainOf(others, next)), 0, ...own);
}

/** The others go up and down in their group, below the first of it. Behind the last of them stands whoever comes after the group. */
function movedInGroup<One extends Grouped>(listed: readonly One[], one: One, before: Address | null): readonly One[] | null {
  const own = groupOf(listed, one);
  const end = listed.indexOf(own.at(-1) ?? one) + 1;
  const place = before === null ? listed.length : indexOf(listed, before);
  if (place <= listed.indexOf(own[0] ?? one) || place > end) return null;
  const without = listed.filter((other) => other !== one);
  return without.toSpliced(place - (place > listed.indexOf(one) ? 1 : 0), 0, one);
}

/** The list when this one goes to stand above that one, or at the end; null when it cannot stand there. */
export const movedTo = <One extends Grouped>(listed: readonly One[], one: One, before: Address | null): readonly One[] | null => (isUnder(listed, one) ? movedInGroup(listed, one, before) : movedWithGroup(listed, one, before));

/** Those it can change places with, and who stands behind the last of them. The first of a group goes over whole groups, the others stay in theirs. */
function rowsOf(listed: readonly Grouped[], one: Grouped): { readonly rows: readonly Grouped[]; readonly behind: Grouped | undefined } {
  if (!isUnder(listed, one)) return { rows: mainsOf(listed), behind: undefined };
  const own = groupOf(listed, one);
  return { rows: own.slice(1), behind: listed[listed.indexOf(own.at(-1) ?? one) + 1] };
}

/** Where somebody comes to stand after a step up or down, by who is after them then; null when there is no such step. */
export function stepFrom(listed: readonly Grouped[], from: Address, way: 'down' | 'up'): { readonly before: Address | null } | null {
  const one = listed[indexOf(listed, from)];
  if (one === undefined) return null;
  const { rows, behind } = rowsOf(listed, one);
  const place = rows.indexOf(one);
  if (place === (way === 'up' ? 0 : rows.length - 1)) return null;
  return { before: (rows[way === 'up' ? place - 1 : place + 2] ?? behind)?.address ?? null };
}

/** The list with somebody in it again who has left: in their own group, as long as there is one, above all who stood below them, and else above the nearest of those. Never in the middle of another group. */
export function backIn<One extends Grouped>(listed: readonly One[], one: One, below: readonly Address[]): readonly One[] {
  const own = groupOf(listed, one);
  const nearest = below.map((address) => listed[indexOf(listed, address)]).find((found) => found !== undefined);
  const next = own.length > 0 ? own.find(({ address }) => below.some((other) => sameAddress(other, address))) : nearest;
  const last = own.at(-1);
  if (next !== undefined) return listed.toSpliced(listed.indexOf(own.length > 0 ? next : mainOf(listed, next)), 0, one);
  return listed.toSpliced(last === undefined ? listed.length : listed.indexOf(last) + 1, 0, one);
}
