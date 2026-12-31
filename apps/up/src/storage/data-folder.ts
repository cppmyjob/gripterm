import path from 'node:path';
import { here } from '../system/here';

/**
 * Where the program keeps its things.
 *
 * Not `~/.gripterm`: that is the folder of the extension for VS Code, and it may be
 * working at this very moment.
 */
export function dataFolder(env: Readonly<Record<string, string | undefined>>, home: string): string {
  return env.GRIPTERM_HOME === undefined ? here.dataFolder(env, home) : path.resolve(env.GRIPTERM_HOME);
}
