import type { Knows } from '../files/knows';
import { Keepers } from '../files/keepers';
import type { Reach } from '../files/reach';
import type { Tortoises } from '../system/windows/tortoise';
import type { AboutServers } from './about-servers';
import type { Errands } from './errands';

interface World {
  readonly errands: Pick<Errands, 'begin' | 'cancel' | 'goOn'>;
  readonly about: (folder: string) => AboutServers;
  readonly reach: Reach;
  readonly home: string;
  readonly tortoises: Pick<Tortoises, 'open'>;
}

/** What the buttons beside a repository do. */
export const buttons = ({ errands, about, reach, home, tortoises }: World): Pick<Knows, 'cancel' | 'errand' | 'server' | 'sure' | 'tool'> => ({
  errand: async (asked) => await reach.to(asked.folder, async () => await Promise.resolve(errands.begin(asked))),
  sure: async ({ folder }) => await Promise.resolve(errands.goOn(folder)),
  cancel: async ({ folder }) => await errands.cancel(folder),
  server: async ({ folder, branch, way, server }) => { about(folder).choose(branch, way, server); return await Promise.resolve({}); },
  tool: async ({ folder }) => await reach.to(folder, async () => {
    const kept = await new Keepers(home).above(folder);
    return kept === null ? { refused: 'Neither git nor Subversion keeps this folder.' } : await tortoises.open(kept.keeper, kept.path);
  }),
});
