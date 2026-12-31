import { mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { type NotNow, wayTo } from '@gripterm/core';
import type { FullEnv } from '../programs/environment';
import { moveTo } from '../system/windows/move';
import { recycle } from '../system/windows/recycle';
import type { Knows } from './knows';
import { mayLookAt } from './local-path';
import type { Reach } from './reach';
import { whyNotFile } from './read-file';

interface World {
  readonly reach: Reach;
  readonly env: FullEnv;
  /** Every folder of every terminal. */
  readonly roots: () => readonly string[];
}

const KEEPERS = /[\\/]\.(?:git|hg|svn)(?:[\\/]|$)/iu;
const WRONG_NAME: NotNow = { refused: 'Windows has no such names: without < > : " | ? * and without a point or a space at the end.' };
const TAKEN: NotNow = { refused: 'This name is taken.' };

/** Where something with this name would lie; null when it is no name for something in this folder. */
function placeFor(folder: string, name: string, most: number): string | null {
  const parts = name.trim().split(/[\\/]/u);
  const place = path.join(folder, ...parts);
  const isName = parts.length <= most && !parts.some((part) => ['', '.', '..'].includes(part)) && mayLookAt(place, [folder]);
  return isName ? place : null;
}

const isTaken = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'EEXIST';

async function make(place: string, what: 'file' | 'folder'): Promise<NotNow | { readonly path: string }> {
  try {
    await mkdir(path.dirname(place), { recursive: true });
    if (what === 'folder') await mkdir(place);
    else await (await open(place, 'wx')).close();
    return { path: place };
  } catch (error) {
    return isTaken(error) ? TAKEN : { refused: whyNotFile(error) };
  }
}

/** What a person can do with files and folders in the tree. Nothing is written over, and nothing is destroyed. */
export function deeds({ reach, env, roots }: World): Knows<'make' | 'recycle' | 'rename'> {
  /** What stays as it is, whoever asks. */
  const whyNot = (file: string): NotNow | null => {
    if (KEEPERS.test(file)) return { refused: 'What keeps the versions of the files stays as it is.' };
    return roots().some((root) => wayTo(file, root) !== null) ? { refused: 'A terminal works in this folder, so it stays as it is.' } : null;
  };
  return {
    make: async ({ folder, name, what }) => await reach.to(folder, async () => {
      const place = placeFor(folder, name, Infinity);
      return place === null ? WRONG_NAME : whyNot(place) ?? await make(place, what);
    }),
    rename: async ({ path: file, name }) => await reach.to(file, async () => {
      const place = placeFor(path.dirname(file), name, 1);
      if (place === null) return WRONG_NAME;
      return whyNot(file) ?? whyNot(place) ?? (place === file ? null : await moveTo(file, place, env)) ?? { path: place };
    }),
    recycle: async ({ path: file }) => await reach.to(file, async () => whyNot(file) ?? await recycle(file, env) ?? {}),
  };
}
