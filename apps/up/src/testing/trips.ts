import type { NotNow } from '@gripterm/core';
import { AboutServers } from '../git/about-servers';
import { Git, STOPPED } from '../git/git';
import type { Trip } from '../git/to-server';
import { NOBODY, at, standsAt, take } from './shops';

const WORLD = { find: async (): Promise<string> => await Promise.resolve('git'), env: NOBODY };
export const git = new Git(WORLD);

/** Goes to a server that lies beside, and starts no program for that. A real fetch starts six, and most tests are about what comes after it. */
class NearGit extends Git {
  public override async go(...[folder, args, how]: Parameters<Git['go']>): Promise<NotNow | string> {
    if (args[0] !== 'fetch') return await super.go(folder, args, how);
    const [server = '', branch = ''] = args.slice(args.indexOf('--') + 1);
    const isThere = take(folder, server, branch.replace(/^\+refs\/heads\/|:.*$/gu, ''));
    how.hears?.('From the server\n');
    if (how.stop?.aborted === true) return STOPPED;
    return isThere ? '' : { refused: "fatal: couldn't find remote ref" };
  }
}
export const near = new NearGit(WORLD);

/** Somebody has seen the list and presses a button. */
export function pressed(folder: string, over: Partial<Trip> = {}): Trip {
  const { branch, head } = standsAt(folder);
  return { root: at(folder), shown: { branch: branch ?? '', head }, about: new AboutServers(), stop: new AbortController().signal, hears: () => undefined, ...over };
}
