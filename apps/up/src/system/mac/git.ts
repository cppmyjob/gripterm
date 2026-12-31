import { stat } from 'node:fs/promises';
import path from 'node:path';
import { ask } from '../../programs/ask';
import type { FullEnv } from '../../programs/environment';

/** Every Mac has a file of this name. Without the tools of its makers it is no git: it opens a window that wants to install them. */
const ONLY_A_DOOR = '/usr/bin/git';

const isFile = async (file: string): Promise<boolean> => await stat(file).then((found) => found.isFile(), () => false);

/** Whether there is a git behind it. The place of the tools may still be written down when they have gone with an older system. */
export async function isRealGit(file: string, env: FullEnv): Promise<boolean> {
  if (file !== ONLY_A_DOOR) return true;
  const tools = await ask({ file: '/usr/bin/xcode-select', args: ['-p'], folder: '/', env });
  return tools !== null && await isFile(path.posix.join(tools.trim(), 'usr/bin/git'));
}
