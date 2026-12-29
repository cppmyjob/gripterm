import type { Commit, History, WorkFolder } from '@gripterm/protocol';
import { tell } from './files-page';

const MINUTE = 60_000;
const LONG = 40;
const AN_HOUR_AGO = 3_600_000;

export const commit = (title: string, over: Partial<Commit> = {}): Commit => ({ id: title.replace(/\W/gu, '').padEnd(LONG, '0'), title, author: 'Ann', agoMs: 2 * MINUTE, ...over });
export const some = (...commits: readonly Commit[]): History['unsent'] => ({ commits, inAll: commits.length });
const NOTHING = some();
const THERE = { server: 'origin', isThere: true, head: '0f0f', saidAgoMs: AN_HOUR_AGO };
/** A branch of which the server has everything. */
export const HISTORY: History = { branch: 'main', servers: ['origin'], push: THERE, pull: THERE, unsent: NOTHING, elsewhere: 0, coming: NOTHING, sent: [commit('First')] };
export const history = (over: Partial<History> = {}): History => ({ ...HISTORY, ...over });

/** The program tells what it has found, and somebody asks once more because they have come back to the window. */
export const git = async (...folders: readonly WorkFolder[]): Promise<void> => { await tell('work', { folders, recent: [], again: null }); };
export const again = async (...folders: readonly WorkFolder[]): Promise<void> => { globalThis.dispatchEvent(new Event('focus')); await git(...folders); };
