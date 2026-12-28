import { lastPart, wayTo } from '@gripterm/core';
import type { WorkFolder } from '@gripterm/protocol';

const folderOf = (way: string): string => way.split('/').slice(0, -1).join('/');

/** Where a file lies, as short as it can be said: from the folder it belongs to, with its name when there are several. */
export function placeOf(path: string, folders: readonly Pick<WorkFolder, 'path'>[]): string {
  const [nearest] = folders.map((folder) => ({ folder, way: wayTo(folder.path, path) })).filter((one) => one.way !== null).sort((one, other) => (one.way?.length ?? 0) - (other.way?.length ?? 0));
  if (nearest === undefined) return path.replace(/[\\/][^\\/]+$/u, '');
  const within = folderOf(nearest.way ?? '');
  if (folders.length === 1) return within;
  return within === '' ? lastPart(nearest.folder.path) : `${lastPart(nearest.folder.path)}/${within}`;
}
