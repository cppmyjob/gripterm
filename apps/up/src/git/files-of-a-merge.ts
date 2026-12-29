import { lstat, open, readdir, realpath, rename } from 'node:fs/promises';
import path from 'node:path';
import { eachOnce } from '@gripterm/core';

/** What a merge does to the files of a folder. */
export interface Changes {
  /** What comes, and git does not know it here yet. A repository inside of this one comes as a folder. */
  readonly come: readonly { readonly way: string; readonly isFolder: boolean }[];
  /** What git knows here, and it will be another one. */
  readonly changed: readonly string[];
  /** What goes. */
  readonly gone: readonly string[];
  /** A repository lies there, and a file comes in its place. Git takes all of that away without a look into it. */
  readonly instead: readonly string[];
  /** The numbers git has for the new texts, by their names. */
  readonly ids: ReadonlyMap<string, string>;
}

/** How git writes that something is not there, and that it is a repository. */
const NOTHING = '000000';
const REPOSITORY = '160000';
const KINDS = /^:(\d+) (\d+) \w+ (\w+)/u;
/** What Windows says when somebody else has the file and does not let go of it. */
const BUSY = 'EBUSY';
const HELD = new Set(['EACCES', BUSY, 'EPERM']);
/** So begins every program and every library. */
const A_PROGRAM = 'MZ';
/** Somebody may only have looked into it in that moment, as a guard against viruses does. */
const A_MOMENT_MS = 300;

/** As `git diff-tree -r -z` prints them: one field with the kinds before and after, and one with the name. */
export function changesIn(printed: string): Changes {
  const fields = printed.split('\0');
  const all = fields.flatMap((field, at) => {
    const [, before = '', after = '', id = ''] = at % 2 === 0 ? KINDS.exec(field) ?? [] : [];
    return before === '' ? [] : [{ before, after, id, way: fields[at + 1] ?? '' }];
  });
  const waysOf = (is: (one: (typeof all)[number]) => boolean): readonly string[] => all.filter(is).map(({ way }) => way);
  const isFile = (kind: string): boolean => kind !== NOTHING && kind !== REPOSITORY;
  return {
    come: all.filter(({ before }) => before === NOTHING).map(({ way, after }) => ({ way, isFolder: after === REPOSITORY })),
    changed: waysOf(({ before, after }) => isFile(before) && after !== NOTHING),
    gone: waysOf(({ before, after }) => isFile(before) && after === NOTHING),
    instead: waysOf(({ before, after }) => before === REPOSITORY && isFile(after)),
    ids: new Map(all.map(({ way, id }) => [way, id])),
  };
}

const above = (way: string): readonly string[] => { const parts = way.split('/'); return parts.slice(1).map((_part, place) => parts.slice(0, place + 1).join('/')); };
const kindOf = async (file: string): Promise<'file' | 'folder' | null> => await lstat(file).then((found) => (found.isDirectory() ? 'folder' : 'file'), () => null);
const waysIn = async (root: string, folder: string): Promise<readonly string[]> => (await readdir(path.join(root, folder), { recursive: true, withFileTypes: true })).filter((one) => !one.isDirectory()).map((one) => path.relative(root, path.join(one.parentPath, one.name)).replaceAll('\\', '/'));

/** What lies already where something new shall go, and does not go itself to make room for it. Nobody has that but this folder. */
export async function inTheWay(root: string, { come, changed, gone }: Pick<Changes, 'changed' | 'come' | 'gone'>): Promise<readonly string[]> {
  // Windows does not tell large letters from small ones. The new name of a file may differ only in them.
  const goes = new Set([...changed, ...gone].map((way) => way.toLowerCase()));
  const stays = (way: string): boolean => !goes.has(way.toLowerCase());
  const folders = [...new Set(come.flatMap(({ way }) => above(way)))].filter(stays);
  const blocked = await Promise.all(folders.map(async (way) => (await kindOf(path.join(root, way)) === 'file' ? [way] : [])));
  const taken = await Promise.all(come.filter(({ way }) => stays(way)).map(async ({ way, isFolder }) => {
    const kind = await kindOf(path.join(root, way));
    if (kind === null || (kind === 'folder' && (isFolder || !(await waysIn(root, way)).some(stays)))) return [];
    return [way];
  }));
  return eachOnce([...blocked.flat(), ...taken.flat()]);
}

/** Why something cannot be done with a file; nothing when it can. */
const whyNot = async (does: Promise<unknown>): Promise<string> => await does.then(() => '', (error: unknown) => (error as NodeJS.ErrnoException).code ?? 'no');
const beginOf = async (file: string, length: number): Promise<string> => {
  const one = await open(file, 'r');
  try { return (await one.read(Buffer.alloc(length), 0, length, 0)).buffer.toString('latin1'); } finally { await one.close(); }
};
/** With the letters it has on the disk. A person may have changed only them, which git does not see, and they stay. */
async function asItIs(file: string): Promise<string> {
  const name = path.basename(await realpath(file).catch(() => file));
  return name.toLowerCase() === path.basename(file).toLowerCase() ? path.join(path.dirname(file), name) : file;
}
/** Whether somebody holds a file so that it cannot be taken away. Git does that before it writes the new one, so this asks for the same, and gives it the name it has. */
async function isHeld(file: string): Promise<boolean> {
  const own = await asItIs(file);
  const why = await whyNot(rename(own, own));
  if (why !== '') return HELD.has(why);
  // A program that runs may get another name, and nobody can take it away either.
  const isBusy = await whyNot(open(own, 'r+').then(async (one) => { await one.close(); })) === BUSY;
  return isBusy && await beginOf(own, A_PROGRAM.length) === A_PROGRAM;
}
const heldNow = async (root: string, ways: readonly string[]): Promise<readonly string[]> => (await Promise.all(ways.map(async (way) => (await isHeld(path.join(root, way)) ? [way] : [])))).flat();

/** Which of these files another program holds. Git would stop there, in the middle of all of them. */
export async function heldOpen(root: string, ways: readonly string[]): Promise<readonly string[]> {
  const held = await heldNow(root, ways);
  if (held.length === 0) return [];
  await new Promise((resolve) => { setTimeout(resolve, A_MOMENT_MS); });
  return await heldNow(root, held);
}

/** There is no file. */
export const NO_FILE = 'nothing';
/** How each of them stands now. Another answer later means that somebody has written there. */
export async function standsOf(root: string, ways: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const standOf = async (way: string): Promise<string> => await lstat(path.join(root, way), { bigint: true }).then((found) => (found.isDirectory() ? NO_FILE : `${found.ino} ${found.mtimeNs} ${found.size}`), () => NO_FILE);
  return new Map(await Promise.all(ways.map(async (way) => [way, await standOf(way)] as const)));
}
