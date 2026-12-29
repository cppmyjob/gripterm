import path from 'node:path';
import { eachOnce, lastPart } from '@gripterm/core';
import type { Named } from '@gripterm/protocol';
import type { Git } from '../git/git';
import { Keepers } from './keepers';
import type { Knows } from './knows';
import { SHORTENED, filesNamed } from './named-files';
import { allNames } from './names';
import type { Where } from './trail';

/** A name written from the root of the project, as many documents do it. The drive of the shell of git looks the same. */
const FROM_THE_PROJECT = /^\/(?!\/|[a-z]\/)/iu;

const partsOf = (words: string): readonly string[] => words.toLowerCase().split(/[\\/]/u).filter((part) => !/^\.{0,2}$/u.test(part));

/** So many parts are the same, counted from the end. */
function inCommon(one: readonly string[], other: readonly string[]): number {
  const differs = one.toReversed().findIndex((part, place) => part !== other.at(-place - 1));
  return differs === -1 ? one.length : differs;
}

/** Every file of that name, wherever it is. When one lies in the same folders as the one that is meant, only that. */
function byName(words: string, all: readonly Named[]): readonly string[] {
  const parts = partsOf(words.slice(words.lastIndexOf(SHORTENED) + 1));
  const same = all.flatMap(({ path: folder, files }) => files.filter((way) => lastPart(way).toLowerCase() === parts.at(-1)).map((way) => path.join(folder, way)));
  const near = same.map((file) => inCommon(partsOf(file), parts));
  return same.filter((_, place) => near[place] === Math.max(...near));
}

/** The files somebody means who has read these words in a terminal, or in a document. */
export async function find({ document, words, everywhere }: Parameters<Knows['find']>[0], where: Where, git: Git): Promise<readonly (readonly string[])[]> {
  const { home, reach, others } = where;
  const folder = document === null ? where.folder : path.dirname(document);
  const project = document === null ? folder : (await new Keepers(home).above(folder))?.path ?? folder;
  const around = document === null ? where : { ...where, folder, others: eachOnce([project, ...others]) };
  const found = await Promise.all(words.map(async (word) => await (document !== null && FROM_THE_PROJECT.test(word) ? filesNamed(word.slice(1), { ...around, folder: project, others: [], beside: null }) : filesNamed(word, around))));
  // An agent may write down no more than the name of what it has read, and the folder of the terminal may have another file of that name.
  const isSure = (place: number): boolean => (found[place]?.length ?? 0) > 0 && partsOf(words[place] ?? '').length > 1;
  if (!everywhere || words.every((_, place) => isSure(place))) return found;
  const all = await allNames(others, { git, reach, keepers: new Keepers(home) });
  return found.map((files, place) => (isSure(place) ? files : eachOnce([...files, ...byName(words[place] ?? '', all)])));
}
