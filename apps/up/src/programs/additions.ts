import { type Dirent, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { Journal } from '../journal';
import { writeWhole } from '../storage/whole-file';

/** In the data folder they are called as beside the program. */
const MODS = 'mods';

function within(folder: string): readonly Dirent[] {
  try {
    return readdirSync(folder, { withFileTypes: true, recursive: true });
  } catch {
    return [];
  }
}
function textIn(file: string): string | null {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function lay(from: string, to: string): void {
  for (const file of within(from).filter((one) => one.isFile()).map((one) => path.join(one.parentPath, one.name))) {
    const [target, text] = [path.join(to, path.relative(from, file)), readFileSync(file, 'utf8')];
    if (textIn(target) !== text) writeWhole(target, text);
  }
}

/**
 * Puts the additions to the programs of agents into the data folder: these programs lay files
 * of their own beside them, and the folder of this one may belong to an administrator. Nothing
 * else there is touched. Answers with the folder of each by the kind of its agent. An agent whose
 * addition could not be put there does without it.
 */
export function layAdditions(from: string, data: string, journal: Pick<Journal, 'write'>): ReadonlyMap<string, string> {
  return new Map(within(from).filter((one) => one.isDirectory() && one.parentPath === from).flatMap(({ name }) => {
    const to = path.join(data, MODS, name);
    try {
      lay(path.join(from, name), to);
      return [[name, to] as const];
    } catch (error) {
      journal.write(`the addition for ${name} could not be put into its folder: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  }));
}
