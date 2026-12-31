import { stat } from 'node:fs/promises';
import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../../programs/environment';
import { askMac } from './ask-mac';

/** This can only move something to the Trash. Where there is none it refuses, and nothing is destroyed. */
const TRASH = `const why = $(); const url = $.NSURL.fileURLWithPath(given('GRIPTERM_FILE'));
return $.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError(url, null, why) ? 'done' : why.localizedDescription.js;`;
const STAYS = 'It stays where it is.';

const isThere = async (file: string): Promise<boolean> => await stat(file).then(() => true, () => false);

/** Moves a file or a folder to the Trash. What that does not take stays. Null when it is done. */
export async function recycle(file: string, env: FullEnv): Promise<NotNow | null> {
  if (!await isThere(file)) return { refused: 'It is not there any more.' };
  const said = await askMac({ words: TRASH, given: { GRIPTERM_FILE: file }, env });
  if (!await isThere(file)) return null;
  return { refused: `${said === null || said === 'done' ? 'macOS did not move it to the Trash.' : said} ${STAYS}` };
}
