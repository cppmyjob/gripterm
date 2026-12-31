import type { FullEnv } from '../../programs/environment';
import type { Started } from '../system';
import { familyOf, processes, tellAll } from './keep';

/** Whoever is just starting another one leaves it behind, so this looks again until nobody is left. */
const MOST_LOOKS = 20;

/** Ends a program with everything it has started, and nobody else. Answers with their numbers. */
export async function endTree({ pid, since, endedAt }: Started, env: FullEnv): Promise<readonly number[]> {
  const known = new Set([pid]);
  const ended = new Set<number>();
  for (let look = 0; look < MOST_LOOKS; look += 1) {
    // The number of one that has ended may belong to somebody else by now. Its group is still its own.
    const family = familyOf(await processes(env), known, since).filter((one) => endedAt === null || one !== pid);
    if (family.length === 0) break;
    tellAll(family, 'SIGKILL');
    for (const one of family) { known.add(one); ended.add(one); }
  }
  return [...ended];
}
