import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { dataFolder } from './data-folder';

/** What is looked at here is how Windows has it, on whichever system the test runs. */
vi.mock('../system/here', async (original) => ({ ...await original<object>(), here: (await import('../system/windows')).WINDOWS }));

it.each([
  ['the one somebody named', { GRIPTERM_HOME: '/tmp/try', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' }, path.resolve('/tmp/try')],
  ['the usual place of programs on Windows', { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' }, path.join('C:\\Users\\me\\AppData\\Local', 'Gripterm')],
  ['a hidden folder at home elsewhere', {}, path.join('/home/me', '.gripterm-up')],
])('is %s', (_what, env, folder) => {
  expect(dataFolder(env, '/home/me')).toBe(folder);
});
