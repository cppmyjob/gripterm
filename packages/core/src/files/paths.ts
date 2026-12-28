const partsOf = (path: string): readonly string[] => path.split(/[\\/]/u).filter((part) => part !== '');
/** Windows does not tell large letters from small ones in a path, and it is known by its drives and its shares. */
const ON_WINDOWS = /^(?:[a-z]:|\\\\)/iu;

/** What a person calls it. Nothing when there is nothing but the root. */
export const lastPart = (path: string): string => partsOf(path).at(-1) ?? '';

/** From a folder to something in it, with / between the parts; null when that lies somewhere else. */
export function wayTo(folder: string, path: string): string | null {
  const [above, below] = [partsOf(folder), partsOf(path)];
  const alike = (one: string, other: string | undefined): boolean => (ON_WINDOWS.test(folder) ? one.toLowerCase() === other?.toLowerCase() : one === other);
  return above.every((part, place) => alike(part, below[place])) ? below.slice(above.length).join('/') : null;
}

export const samePath = (one: string, other: string): boolean => wayTo(one, other) === '';

/** Each of them once, where it stands first. */
export const eachOnce = (paths: readonly string[]): readonly string[] => paths.filter((path, place) => paths.findIndex((other) => samePath(other, path)) === place);
