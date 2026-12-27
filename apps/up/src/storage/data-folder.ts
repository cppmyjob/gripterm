import path from 'node:path';

/**
 * Where the program keeps its things.
 *
 * Not `~/.gripterm`: that is the folder of the extension for VS Code, and it may be
 * working at this very moment.
 */
export function dataFolder(env: Readonly<Record<string, string | undefined>>, home: string): string {
  if (env.GRIPTERM_HOME !== undefined) return path.resolve(env.GRIPTERM_HOME);
  return env.LOCALAPPDATA === undefined ? path.join(home, '.gripterm-up') : path.join(env.LOCALAPPDATA, 'Gripterm');
}
