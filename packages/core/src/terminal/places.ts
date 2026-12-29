import { eachOnce, samePath, wayTo } from '../files/paths';

/** Where the agent of a terminal works beside the folder it was opened in. */
export interface Places {
  /** The person wants to see them. */
  readonly added: readonly string[];
  /** The agent has named files in them. The one it has named last comes first. */
  readonly found: readonly string[];
  /** The person has taken them away, so they do not come back by themselves. */
  readonly dropped: readonly string[];
  /** Those that were found and that the person has not said yet they know of, the last one to come first. Left out when there are none. */
  readonly unseen?: readonly string[];
}

export const NO_PLACES: Places = { added: [], found: [], dropped: [] };

/** Each of them is looked at whenever the agent has done something, so somebody has to go when another one comes. */
const MOST_FOUND = 10;

const has = (folders: readonly string[], folder: string): boolean => folders.some((other) => samePath(other, folder));
const without = (folders: readonly string[], folder: string): readonly string[] => folders.filter((other) => !samePath(other, folder));

/** Lists from before 0.1.4 do not have them, and neither has one in which there are none. */
const withUnseen = ({ unseen: _before, ...places }: Places, unseen: readonly string[]): Places => (unseen.length === 0 ? places : { ...places, unseen });

export const withAdded = ({ added, found, dropped, unseen = [] }: Places, folder: string): Places =>
  withUnseen({ added: has(added, folder) ? added : [...added, folder], found: without(found, folder), dropped: without(dropped, folder) }, without(unseen, folder));

/** Whatever lies in it goes with it: a person may have added a folder deep in a project, and the project is what they see. */
export function withDropped({ added, found, dropped, unseen = [] }: Places, folder: string): Places {
  const outside = (other: string): boolean => wayTo(folder, other) === null;
  return withUnseen({ added: added.filter(outside), found: found.filter(outside), dropped: [...without(dropped, folder), folder] }, unseen.filter(outside));
}

/** The agent has named files in these, the last one first. The very same places when nothing is new. */
export function withFound(places: Places, folders: readonly string[]): Places {
  const isDropped = (folder: string): boolean => places.dropped.some((dropped) => wayTo(dropped, folder) !== null);
  const found = eachOnce([...folders, ...places.found]).filter((folder) => !has(places.added, folder) && !isDropped(folder)).slice(0, MOST_FOUND);
  const isSame = found.length === places.found.length && found.every((folder) => has(places.found, folder));
  const fresh = found.filter((folder) => !has(places.found, folder));
  return isSame ? places : withUnseen({ ...places, found }, [...fresh, ...(places.unseen ?? []).filter((folder) => has(found, folder))]);
}

/** The person knows now of all that have come by themselves. */
export const withSeen = (places: Places): Places => withUnseen(places, []);

/** It is not on the disk any more. What the person has added stays: they know best whether it comes back. */
export const withoutGone = (places: Places, folder: string): Places => (has(places.found, folder) ? withUnseen({ ...places, found: without(places.found, folder) }, without(places.unseen ?? [], folder)) : places);
