import type { TextFile } from '@gripterm/protocol';
import { change, filesOf } from '../git/commit';
import type { Git } from '../git/git';
import type { Knows } from './knows';
import type { Reach } from './reach';
import { seenIn } from './read-file';

const LEFT_LIKE_THIS = 'A commit has left it like this. Nothing can be changed here.';

interface World {
  readonly git: Git;
  readonly reach: Reach;
  readonly locale: string;
}

const locked = (file: TextFile | null): TextFile | null => (file === null ? null : { ...file, locked: LEFT_LIKE_THIS });

/** What was changed by somebody, some time ago. */
export function committed({ git, reach, locale }: World): Pick<Knows, 'change' | 'commit'> {
  const see = async (file: string, bytes: Buffer | null): ReturnType<typeof seenIn> => (bytes === null ? { refused: 'This file is not in this commit.' } : await seenIn(file, bytes, { letters: null, locale }));
  const read = async (asked: Parameters<Knows['change']>[0]): ReturnType<Knows['change']> => {
    const found = await change(git, asked);
    if ('refused' in found) return found;
    // Of a file that was deleted what it was is all there is to see.
    const [now, before] = found.now === null ? [found.before, null] : [found.now, found.before];
    const seen = await see(asked.path, now);
    if ('refused' in seen) return seen;
    const old = await see(asked.path, before);
    return { picture: seen.picture, file: locked(seen.file), before: 'refused' in old ? null : old.file?.text ?? null };
  };
  return {
    commit: async ({ folder, id }) => await reach.to(folder, async () => await filesOf(git, folder, id)),
    change: async (asked) => await reach.to(asked.folder, async () => await read(asked)),
  };
}
