import type { Named } from '@gripterm/protocol';

export const MOST_FOUND = 100;

/** A file by its way, once more in small letters: they are compared at every key that is pressed. */
interface Known {
  readonly path: string;
  readonly way: string;
  readonly small: string;
}

/** Every file of these folders, ready to be looked through. */
export const known = (folders: readonly Named[]): readonly Known[] => folders.flatMap(({ path, files }) => files.map((way) => ({ path, way, small: way.toLowerCase() })));

/** The smaller the nearer: the name begins with it, has it somewhere, or only the way has it. Null when a word is missing. */
function distance(small: string, words: readonly string[]): number | null {
  if (!words.every((word) => small.includes(word))) return null;
  const name = small.slice(small.lastIndexOf('/') + 1);
  if (name.startsWith(words[0] ?? '')) return 0;
  return words.some((word) => name.includes(word)) ? 1 : 2;
}

/** The files somebody may mean with these words, the likely ones first, by their whole paths, and how many there are in all. */
export function matching(all: readonly Known[], written: string): { readonly found: readonly string[]; readonly inAll: number } {
  const words = written.toLowerCase().replaceAll('\\', '/').split(/\s+/u).filter((word) => word !== '');
  const near = all.flatMap(({ path, way, small }) => {
    const far = distance(small, words);
    return far === null ? [] : [{ path, way, far }];
  }).sort((one, other) => one.far - other.far || one.way.length - other.way.length);
  return { found: near.slice(0, MOST_FOUND).map(({ path, way }) => (path.startsWith('/') ? `${path}/${way}` : `${path}\\${way.replaceAll('/', '\\')}`)), inAll: near.length };
}
