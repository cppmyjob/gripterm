import { randomBytes } from 'node:crypto';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Knows } from './knows';
import { pictureIn } from './picture';

/** As long as somebody may go on with the conversation it was given to. */
const KEPT_MS = 2_592_000_000;
const LONGEST_NAME = 40;
const BYTES = 3;
/** What an agent can look at. It goes by the ending. */
const ENDINGS: Readonly<Record<string, string>> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

const placeIn = (folder: string): string => path.join(folder, 'pictures');
/** One word, so that no agent takes it for two. */
const wordOf = (name: string): string => path.parse(name.split(/[\\/]/u).at(-1) ?? '').name.replaceAll(/[^\p{L}\p{N}]+/gu, '-').replace(/^-/u, '').slice(0, LONGEST_NAME);

/** Pictures that somebody has dragged here from another program. A browser does not say where they lie, so an agent gets a copy. */
export function copies(folder: string): Knows<'copy'> {
  return {
    copy: async ({ name, data }) => {
      const bytes = Buffer.from(data, 'base64');
      const ending = ENDINGS[pictureIn(bytes)?.type ?? ''];
      if (ending === undefined) return { refused: 'An agent can look at a picture that is a PNG, JPEG, GIF or WebP. This one is something else.' };
      const file = path.join(placeIn(folder), `${wordOf(name)}-${randomBytes(BYTES).toString('hex')}.${ending}`);
      await mkdir(placeIn(folder), { recursive: true });
      await writeFile(file, bytes, { flag: 'wx' });
      return { path: file };
    },
  };
}

/** Throws the old ones away. */
export async function tidyCopies(folder: string): Promise<void> {
  const names = await readdir(placeIn(folder)).catch(() => []);
  await Promise.all(names.map(async (name) => {
    const file = path.join(placeIn(folder), name);
    if (Date.now() - (await stat(file)).mtimeMs > KEPT_MS) await rm(file, { force: true });
  }));
}
