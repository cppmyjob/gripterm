import { wayTo } from '@gripterm/core';
import type { Mark, WorkFolder } from '@gripterm/protocol';

/** As an editor does it: what clashes is seen first, then what has changed, then what is new. */
const WEIGHT: Readonly<Record<Mark, number>> = { clash: 3, changed: 2, moved: 1, added: 1, new: 1, gone: 0 };

/** Windows does not tell large letters from small ones. */
export const keyOf = (path: string): string => path.toLowerCase();

/** The folders around a file, from the nearest one up to the folder that is known. */
function foldersAround(path: string, root: string): readonly string[] {
  const deep = (wayTo(root, path) ?? '').split('/').length;
  const folders: string[] = [];
  for (let around = path; folders.length < deep;) {
    around = around.replace(/[\\/][^\\/]*$/u, '');
    folders.push(around);
  }
  return folders;
}

/** The mark of every file that has changed, and for every folder around them the most important one of those in it. A file that is gone gives nothing to its folder. */
export function marksOf(folders: readonly WorkFolder[]): ReadonlyMap<string, Mark> {
  const marks = new Map<string, Mark>();
  for (const [root, { path, mark }] of folders.flatMap((folder) => folder.changed.map((file) => [folder.path, file] as const))) {
    marks.set(keyOf(path), mark);
    for (const folder of mark === 'gone' ? [] : foldersAround(path, root)) {
      const before = marks.get(keyOf(folder));
      if (before === undefined || WEIGHT[mark] > WEIGHT[before]) marks.set(keyOf(folder), mark);
    }
  }
  return marks;
}
