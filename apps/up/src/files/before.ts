import path from 'node:path';
import { type LettersName, type NotNow, samePath, wayTo } from '@gripterm/core';
import type { Git } from '../git/git';
import type { Repositories } from '../git/repositories';
import { Keepers } from './keepers';
import { MOST_OF_A_TEXT } from './read-file';
import { decodeAnother, plainEnds } from './text';

interface World {
  readonly git: Git;
  readonly repositories: Repositories;
  readonly home: string;
  readonly locale: string;
}

const committed = async (git: Git, root: string, file: string): Promise<Buffer | null> => {
  const bytes = await git.bytes(root, ['cat-file', 'blob', `HEAD:${wayTo(root, file) ?? ''}`]);
  return 'refused' in bytes ? null : bytes;
};

/** It may have another name there. */
async function underItsOldName(root: string, file: string, { git, repositories }: World): Promise<Buffer | null> {
  await repositories.lookNow(root);
  const was = repositories.of(root).seen?.changed.find((changed) => samePath(changed.path, file))?.was ?? null;
  return was === null ? null : await committed(git, root, was);
}

/** The text of a file as the last commit has it; null when there is none. */
export async function textBefore({ path: file, letters }: { readonly path: string; readonly letters: LettersName | null }, world: World): Promise<NotNow | { readonly text: string | null }> {
  const kept = await new Keepers(world.home).above(path.dirname(file));
  const bytes = kept?.keeper === 'git' ? await committed(world.git, kept.path, file) ?? await underItsOldName(kept.path, file, world) : null;
  if (bytes === null) return { text: null };
  if (bytes.length > MOST_OF_A_TEXT) return { refused: 'The last commit has a file here that is too large to be compared.' };
  const read = decodeAnother(bytes, world.locale, letters);
  return { text: read === null ? null : plainEnds(read.text) };
}
