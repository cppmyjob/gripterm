import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../../programs/environment';
import { askMac } from './ask-mac';

/** The usual ways of Node put a file in the place of another one without a word. This one moves nothing to a name that is taken, whoever took it a moment ago. */
const EXCLUSIVE = 4;
const MOVE = `ObjC.bindFunction('renamex_np', ['int', ['char *', 'char *', 'unsigned int']]);
if ($.renamex_np(given('GRIPTERM_FROM').UTF8String, given('GRIPTERM_TO').UTF8String, ${EXCLUSIVE}) === 0) return 'done';
const files = $.NSFileManager.defaultManager; if (!files.fileExistsAtPath(given('GRIPTERM_FROM'))) return 'gone';
return files.fileExistsAtPath(given('GRIPTERM_TO')) ? 'taken' : '';`;

const REASONS: Readonly<Record<string, string>> = { gone: 'It is not there any more.', taken: 'This name is taken.' };

/** Gives a file or a folder another path, and writes over nothing. Null when it is done. */
export async function moveTo(from: string, to: string, env: FullEnv): Promise<NotNow | null> {
  const said = await askMac({ words: MOVE, given: { GRIPTERM_FROM: from, GRIPTERM_TO: to }, env });
  return said === 'done' ? null : { refused: REASONS[said ?? ''] ?? 'macOS does not let anybody here change this name.' };
}
