import path from 'node:path';
import { type NotNow, wayTo } from '@gripterm/core';
import type { Draft, Picture } from '@gripterm/protocol';
import { Keepers } from './keepers';
import type { Knows } from './knows';
import type { Reach } from './reach';
import { readSomething } from './read-file';
import { saveFile } from './save-file';

interface World {
  readonly reach: Reach;
  readonly home: string;
  /** The language of the person, for old files that do not say in which letters they are written. */
  readonly locale: string;
}

/** An address with a program or a drive before it, or of another computer. */
const ELSEWHERE = /^(?:[a-z][a-z\d+.-]*:|[\\/]{2})/iu;

function decoded(address: string): string {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

/** Beside the document or from the root of its project, as documents name their pictures. */
async function placesOf(document: string, address: string, { reach, home }: World): Promise<readonly string[]> {
  const [written = ''] = address.split(/[?#]/u);
  const way = decoded(written);
  if (way === '' || ELSEWHERE.test(way)) return [];
  const folder = path.dirname(document);
  const project = (await new Keepers(home).above(folder))?.path ?? reach.chosen().find((chosen) => wayTo(chosen, folder) !== null) ?? folder;
  return /^[\\/]/u.test(way) ? [path.join(project, way)] : [path.join(folder, way), path.join(project, way)];
}

async function pictureFor(document: string, address: string, world: World): Promise<NotNow | { readonly picture: Picture }> {
  for (const file of await placesOf(document, address, world)) {
    const found = await world.reach.to(file, async () => await readSomething(file, { known: null, letters: null, locale: world.locale }));
    if ('picture' in found && found.picture !== null) return { picture: found.picture };
  }
  return { refused: 'There is no such picture beside this document.' };
}

/** What can be asked about one file: what is in it, and what somebody writes into it. */
export function texts(world: World): Knows<'draft' | 'drafts' | 'file' | 'picture' | 'save'> {
  const { reach, locale } = world;
  /** They outlive the page, which may be loaded again at any moment. They are not written to the disk. */
  const drafts = new Map<string, Draft>();
  // Windows does not tell large letters from small ones in a path.
  const keyOf = (file: string): string => file.toLowerCase();
  return {
    file: async ({ path: file, known, letters }) => await reach.to(file, async () => await readSomething(file, { known, letters, locale })),
    picture: async ({ document, address }) => await reach.to(document, async () => await pictureFor(document, address, world)),
    save: async (draft) => await reach.to(draft.path, async () => {
      const saved = await saveFile(draft, locale);
      const key = keyOf(draft.path);
      if ('stamp' in saved && saved.stamp !== null && drafts.get(key)?.text === draft.text) drafts.delete(key);
      return saved;
    }),
    draft: async ({ path: file, draft }) => {
      if (draft === null) drafts.delete(keyOf(file));
      else drafts.set(keyOf(file), draft);
      return await Promise.resolve({});
    },
    drafts: async () => await Promise.resolve({ drafts: [...drafts.values()] }),
  };
}
