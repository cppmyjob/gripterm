import { eachOnce, samePath } from '../files/paths';
import type { Terminal } from '../terminal/terminal';

/** A folder the person has started a terminal in. */
export interface Visited {
  readonly folder: string;
  /** When that was the last time; null when nobody has noted it down. */
  readonly at: number | null;
}

/** Nobody reads a longer list: whoever looks for an older one writes it. */
const MOST = 10;

interface Before {
  readonly terminals: readonly Terminal[];
  readonly visited?: readonly Visited[];
}

/** The last one first. A list from before this was noted down begins with the folders of its terminals. */
export const visitedOn = ({ terminals, visited }: Before): readonly Visited[] => visited ?? eachOnce(terminals.map(({ folder }) => folder).reverse()).slice(0, MOST).map((folder) => ({ folder, at: null }));

export const withoutVisited = (before: Before, folder: string): readonly Visited[] => visitedOn(before).filter((one) => !samePath(one.folder, folder));

export const withVisited = (before: Before, folder: string, now: number): readonly Visited[] => [{ folder, at: now }, ...withoutVisited(before, folder)].slice(0, MOST);
