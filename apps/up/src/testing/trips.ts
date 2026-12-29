import { AboutServers } from '../git/about-servers';
import { Git } from '../git/git';
import type { Trip } from '../git/to-server';
import { NOBODY, at, standsAt } from './shops';

export const git = new Git({ find: async () => await Promise.resolve('git'), env: NOBODY });

/** Somebody has seen the list and presses a button. */
export function pressed(folder: string, over: Partial<Trip> = {}): Trip {
  const { branch, head } = standsAt(folder);
  return { root: at(folder), shown: { branch: branch ?? '', head }, about: new AboutServers(), stop: new AbortController().signal, hears: () => undefined, ...over };
}
