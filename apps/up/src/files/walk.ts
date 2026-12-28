import { readdir } from 'node:fs/promises';
import path from 'node:path';

/** What keeps the versions, and the libraries of others: many files, and nobody works on them. */
const NOT_WORK: ReadonlySet<string> = new Set(['.git', '.hg', '.svn', 'node_modules']);

interface Level {
  readonly files: string[];
  readonly next: string[];
  readonly repositories: string[];
}

/** What lies in one folder: its files, the folders in it, and those of them that are repositories. */
async function look(root: string, folder: string, { files, next, repositories }: Level): Promise<void> {
  const entries = await readdir(path.join(root, folder), { withFileTypes: true }).catch(() => []);
  // Whoever keeps the versions knows the files better.
  if (folder !== '' && entries.some(({ name }) => name === '.git')) { repositories.push(folder); return; }
  for (const entry of entries) {
    const way = folder === '' ? entry.name : `${folder}/${entry.name}`;
    if (entry.isFile()) files.push(way);
    // A folder that leads somewhere else could lead back here.
    else if (entry.isDirectory() && !NOT_WORK.has(entry.name)) next.push(way);
  }
}

/** The files of a folder that nobody keeps, by their way from there, the nearest first, and the repositories that lie in it. Not many more files than `most`: a folder may hold a whole disk. */
export async function walk(root: string, most: number): Promise<{ readonly files: readonly string[]; readonly repositories: readonly string[] }> {
  const [files, repositories]: [string[], string[]] = [[], []];
  for (let folders: readonly string[] = ['']; folders.length > 0 && files.length < most;) {
    const next: string[] = [];
    for (const folder of folders) if (files.length < most) await look(root, folder, { files, next, repositories });
    folders = next;
  }
  return { files: files.slice(0, most), repositories };
}
