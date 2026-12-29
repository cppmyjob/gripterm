import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { NotNow } from '@gripterm/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Git } from '../git/git';
import { committed } from './committed';
import { Reach } from './reach';

/** Nobody's own settings, name or keys. */
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'a@example.com' } as Record<string, string>;
const PICTURE = Buffer.from('89504e470d0a1a0a00000001', 'hex');
const LONG = 'the same line\n'.repeat(20);
let root = '';
/** The numbers of the commits, by what was written about them. */
const ids: Record<string, string> = {};
const at = (way: string): string => path.join(root, way);
const run = (folder: string, ...args: readonly string[]): string => execFileSync('git', args, { cwd: at(folder), env: ENV, stdio: 'pipe', windowsHide: true }).toString().trim();
const put = (way: string, text: Buffer | string): void => { writeFileSync(at(way), text); };
function commit(folder: string, title: string): void {
  run(folder, 'add', '-A');
  run(folder, 'commit', '-qm', title);
  ids[title] = run(folder, 'rev-parse', 'HEAD');
}

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-commit-')));
  mkdirSync(at('shop/src'), { recursive: true });
  run('shop', 'init', '-q', '-b', 'main', '--template=');
  put('shop/src/a.ts', 'one\r\ntwo\r\n');
  put('shop/old name.md', LONG);
  put('shop/gone.txt', Buffer.from([0xCF, 0xEB, 0xE0, 0xED]));
  commit('shop', 'First');
  put('shop/src/a.ts', 'one\r\n2\r\n');
  renameSync(at('shop/old name.md'), at('shop/new name.md'));
  put('shop/new name.md', `${LONG}and more\n`);
  rmSync(at('shop/gone.txt'));
  put('shop/logo.png', PICTURE);
  commit('shop', 'All kinds');
  run('shop', 'checkout', '-q', '-b', 'side', 'HEAD~1');
  put('shop/side.ts', 'side\n');
  commit('shop', 'Beside');
  run('shop', 'checkout', '-q', 'main');
  run('shop', 'merge', '-q', '--no-ff', '-m', 'Together', 'side');
  ids.Together = run('shop', 'rev-parse', 'HEAD');
});
afterAll(() => { rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

const knows = committed({ git: new Git({ find: async () => await Promise.resolve('git'), env: ENV }), reach: new Reach(() => []), locale: 'ru-RU' });
/** As a person reads it. */
async function filesOf(folder: string, title: string): Promise<NotNow | readonly string[]> {
  const found = await knows.commit({ folder: at(folder), id: ids[title] ?? title });
  const short = (file: string): string => path.relative(at(folder), file).replaceAll('\\', '/');
  return 'refused' in found ? found : [`${found.inAll} in all`, ...found.files.map(({ path: file, mark, was }) => `${mark} ${short(file)}${was === null ? '' : ` was ${short(was)}`}`)];
}
const change = async (title: string, way: string, was: string | null = null): Promise<object> => await knows.change({ folder: at('shop'), id: ids[title] ?? title, path: at(`shop/${way}`), was: was === null ? null : at(`shop/${was}`) });

describe('which files a commit has changed', () => {
  it('every kind of change, and all of them for the first one', async () => {
    expect(await filesOf('shop', 'All kinds')).toStrictEqual(['4 in all', 'gone gone.txt', 'added logo.png', 'moved new name.md was old name.md', 'changed src/a.ts']);
    expect(await filesOf('shop', 'First')).toStrictEqual(['3 in all', 'added gone.txt', 'added old name.md', 'added src/a.ts']);
  });

  it('of a merge what it has brought into the branch', async () => {
    expect(await filesOf('shop', 'Together')).toStrictEqual(['1 in all', 'added side.ts']);
  });

  it('in a copy that has not everything nobody guesses, and nobody asks the server', async () => {
    const url = `file://${at('shop').replaceAll('\\', '/')}`;
    run('.', 'clone', '-q', '--depth', '2', url, 'shallow');
    run('shop', 'config', 'uploadpack.allowFilter', 'true');
    run('.', 'clone', '-q', '--filter=blob:none', '--no-checkout', url, 'partial');
    expect(await filesOf('shallow', 'Together')).toStrictEqual(['1 in all', 'added side.ts']);
    expect(await filesOf('shallow', 'Beside')).toStrictEqual({ refused: expect.stringMatching(/^This copy of the repository does not have what was before this commit\. /u) as string });
    // To see that a file was only moved git would have to compare texts that are not here.
    expect(await filesOf('partial', 'All kinds')).toStrictEqual(['5 in all', 'gone gone.txt', 'added logo.png', 'added new name.md', 'gone old name.md', 'changed src/a.ts']);
    expect(await knows.change({ folder: at('partial'), id: ids['All kinds'] ?? '', path: at('partial/src/a.ts'), was: null })).toStrictEqual({ refused: expect.stringContaining('could not fetch') as string });
  });

  it('what is no commit, and a folder nobody looks at', async () => {
    expect(await filesOf('shop', '--help')).toStrictEqual({ refused: 'This is no number of a commit.' });
    expect(await filesOf('shop', '1'.repeat(40))).toStrictEqual({ refused: expect.stringContaining('git cat-file') as string });
    expect(await knows.commit({ folder: '\\\\server\\share', id: '1'.repeat(40) })).toStrictEqual({ refused: 'Gripterm does not look there.' });
    expect(await change('--help', 'a.ts')).toStrictEqual({ refused: 'This is no number of a commit.' });
  });
});

describe('what a commit has changed in a file', () => {
  const LOCKED = 'A commit has left it like this. Nothing can be changed here.';

  it('its text now and before, whatever its name was', async () => {
    expect(await change('All kinds', 'src/a.ts')).toMatchObject({ file: { path: at('shop/src/a.ts'), text: 'one\n2\n', letters: { name: 'utf-8' }, locked: LOCKED }, picture: null, before: 'one\ntwo\n' });
    expect(await change('All kinds', 'new name.md', 'old name.md')).toMatchObject({ file: { text: `${LONG}and more\n` }, before: LONG });
    expect(await change('Together', 'side.ts')).toMatchObject({ file: { text: 'side\n' }, before: null });
    expect(await change('First', 'src/a.ts')).toMatchObject({ file: { text: 'one\ntwo\n' }, before: null });
  });

  it('of one that was deleted there what it was, in the letters of the person', async () => {
    expect(await change('All kinds', 'gone.txt')).toMatchObject({ file: { text: '\u041F\u043B\u0430\u043D', letters: { name: 'windows-1251' }, guessed: true, locked: LOCKED }, before: null });
  });

  it('a picture is a picture, and what is not in the commit is not shown', async () => {
    expect(await change('All kinds', 'logo.png')).toMatchObject({ file: null, picture: { type: 'image/png', data: PICTURE.toString('base64') }, before: null });
    expect(await change('All kinds', 'nowhere.ts')).toStrictEqual({ refused: 'This file is not in this commit.' });
  });
});
