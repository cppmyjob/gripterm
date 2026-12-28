import path from 'node:path';
import type { Named } from '@gripterm/protocol';
import type { Git } from '../git/git';
import type { Keepers } from './keepers';
import type { Reach } from './reach';
import { walk } from './walk';

/** Beyond that nobody finds anything by its name, and the page would be busy with the list. */
const MOST_NAMES = 100_000;
/** How git writes down a repository that belongs to this one. */
const A_REPOSITORY = '160000 ';

interface World {
  readonly git: Git;
  readonly reach: Reach;
  readonly keepers: Keepers;
}

const fieldsOf = (printed: unknown): readonly string[] => (typeof printed === 'string' ? printed.split('\0').filter((field) => field !== '') : []);

/** The files of one repository by their way from its root, and the repositories that lie in it. What git leaves out is not among them. */
async function namesIn(root: string, git: Git): Promise<{ readonly files: readonly string[]; readonly repositories: readonly string[] }> {
  const [kept, others, deleted] = (await Promise.all([['--stage'], ['--others', '--exclude-standard'], ['--deleted']].map(async (args) => await git.text(root, ['ls-files', '-z', ...args])))).map(fieldsOf);
  const gone = new Set(deleted);
  // Before the name of a file that is kept there are its kind, its number and a tab.
  const wayOf = (field: string): string => field.slice(field.indexOf('\t') + 1);
  const files = [...(kept ?? []).filter((field) => !field.startsWith(A_REPOSITORY)).map(wayOf), ...(others ?? []).filter((way) => !way.endsWith('/'))];
  return {
    // One that two have changed is written down more than once.
    files: [...new Set(files)].filter((way) => !gone.has(way)),
    repositories: [...(kept ?? []).filter((field) => field.startsWith(A_REPOSITORY)).map(wayOf), ...(others ?? []).filter((way) => way.endsWith('/')).map((way) => way.slice(0, -1))],
  };
}

/** The names of all files in these folders, each file once: a folder may lie in another one of them, and a repository in another repository. */
export async function allNames(folders: readonly string[], { git, reach, keepers }: World): Promise<readonly Named[]> {
  const found = new Map<string, Named>();
  const queue = [...folders];
  let left = MOST_NAMES;
  for (let folder = queue.shift(); folder !== undefined && left > 0; folder = queue.shift()) {
    const root = folder;
    if (found.has(root.toLowerCase()) || !await reach.allows(root)) continue;
    const isRepository = (await keepers.above(root))?.keeper === 'git';
    const { files, repositories } = isRepository ? await namesIn(root, git) : await walk(root, left);
    found.set(root.toLowerCase(), { path: root, files: files.slice(0, left) });
    left -= files.length;
    queue.push(...repositories.map((way) => path.join(root, way)));
  }
  return [...found.values()];
}
