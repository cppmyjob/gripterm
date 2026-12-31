import path from 'node:path';

/** The whole program is tried on both systems it runs on, and some things have another name on each. */
export const ON_A_MAC = process.platform === 'darwin';

/** The keys as they stand in the tests, by how Windows calls them, and the same ones on a Mac. */
const OF_A_MAC: Readonly<Record<string, string>> = { 'Control+,': 'Meta+,', PageUp: 'ArrowUp', PageDown: 'ArrowDown' };
export function keysHere(keys: string): string {
  if (!ON_A_MAC) return keys;
  const [, held = '', key = ''] = /^Alt\+(Shift\+)?(.+)$/u.exec(keys) ?? [];
  return key === '' ? OF_A_MAC[keys] ?? keys : `Control+Meta+${held}${OF_A_MAC[key] ?? key}`;
}
/** What is held for a click on a path, and how that is called. */
export const WITH_A_CLICK = ON_A_MAC ? { key: 'Meta', words: '\u2318click' } : { key: 'Control', words: 'Ctrl+click' };

/** What is held so that the mouse is for the window and not for an agent that listens to it. */
export const FOR_THE_WINDOW = ON_A_MAC ? 'Alt' : 'Shift';

/** Where npm lies beside its Node, and where it puts the programs of everybody. */
export const NPM = path.join(path.dirname(process.execPath), ON_A_MAC ? '../lib/node_modules/npm/bin/npm-cli.js' : 'node_modules/npm/bin/npm-cli.js');
export const installedIn = (prefix: string): string => path.join(prefix, ON_A_MAC ? 'lib/node_modules' : 'node_modules');
export const commandIn = (prefix: string): string => `"${path.join(prefix, ON_A_MAC ? 'bin/gripterm' : 'gripterm.cmd')}"`;
