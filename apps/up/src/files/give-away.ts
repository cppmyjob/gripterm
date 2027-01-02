import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { type NotNow, type ThemeChoice, freeName } from '@gripterm/core';
import type { FolderChoice } from '@gripterm/protocol';
import type { Knows } from './knows';
import { meaningOf } from './read-file';

interface From {
  /** Where the window for the folder opens the first time. */
  readonly home: string;
  readonly choose: (near: string) => Promise<FolderChoice>;
  readonly theme: (theme: ThemeChoice) => Promise<NotNow | { readonly text: string }>;
  readonly workflow: (id: string) => Promise<NotNow | { readonly text: string }>;
}

/** Somebody who has so many of them there looks for another folder. */
const MOST = 1000;
/** Writes over nothing: a name that is taken gets a number. */
async function writeBeside(folder: string, name: string, text: string): Promise<string> {
  for (let more = 1; ; more += 1) {
    const file = path.join(folder, `${name}${more === 1 ? '' : ` ${more}`}.json`);
    try {
      await writeFile(file, text, { flag: 'wx' });
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || more === MOST) throw error;
    }
  }
}

/** What a file says it is called, and nothing when it does not say it or nobody can read it. */
function nameIn(text: string): string {
  try {
    const { name } = JSON.parse(text) as { readonly name?: unknown };
    return typeof name === 'string' ? name : '';
  } catch {
    return '';
  }
}

/** What the person has made goes into a folder they choose in a window of the system, for somebody else. Nobody writes anywhere else with that. */
export function givesAway({ home, choose, theme, workflow }: From): Knows<'give-away'> {
  let near = home;
  const goOnThere = (folder: string): void => { near = folder; };
  return {
    'give-away': async ({ what }) => {
      const found = what.kind === 'workflow' ? await workflow(what.id) : await theme(what);
      if ('refused' in found) return found;
      const { folder, refused } = await choose(near);
      if (refused !== null) return { refused };
      if (folder === null) return { path: null };
      goOnThere(folder);
      try {
        return { path: await writeBeside(folder, freeName(nameIn(found.text), { taken: [], usual: what.id }), found.text) };
      } catch (error) {
        const { code } = error as NodeJS.ErrnoException;
        return { refused: meaningOf(code) ?? `The file cannot be written there (${code ?? 'nobody says why'}).` };
      }
    },
  };
}
