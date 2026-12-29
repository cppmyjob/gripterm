import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import * as disk from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PATIENT, clear } from '../testing/patience';
import { type Changes, changesIn, heldOpen, inTheWay, standsOf } from './files-of-a-merge';

vi.setConfig(PATIENT);
vi.mock('node:fs/promises', async (original) => { const all = await original<typeof disk>(); return { ...all, open: vi.fn(all.open), rename: vi.fn(all.rename) }; });

let root = '';
const put = (...ways: readonly string[]): void => { for (const way of ways) { mkdirSync(path.dirname(path.join(root, way)), { recursive: true }); writeFileSync(path.join(root, way), way); } };
beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), 'gripterm-merge-')); });
afterEach(async () => { await clear(root); });

/** What comes, and what goes. */
const changes = (come: readonly string[], ...gone: readonly string[]): Changes => ({ come: come.map((way) => ({ way, isFolder: way === 'vendor' })), changed: [], gone, instead: [], ids: new Map() });

it('git tells what comes, what goes and what changes, in whatever letters', () => {
  const line = (before: string, after: string, mark: string, way: string): string => `:${before} ${after} 1a2b 3c4d ${mark}\0${way}\0`;
  expect(changesIn([line('000000', '100644', 'A', ':new\n1.txt'), line('100644', '100755', 'M', '\u043F\u043B\u0430\u043D 1.md'), line('120000', '000000', 'D', 'link'), line('000000', '160000', 'A', 'vendor'), line('160000', '160000', 'M', 'other'), line('160000', '120000', 'T', 'tool'), line('100644', '160000', 'T', 'lib')].join('')))
    .toStrictEqual({ come: [{ way: ':new\n1.txt', isFolder: false }, { way: 'vendor', isFolder: true }], changed: ['\u043F\u043B\u0430\u043D 1.md', 'lib'], gone: ['link'], instead: ['tool'], ids: new Map([':new\n1.txt', '\u043F\u043B\u0430\u043D 1.md', 'link', 'vendor', 'other', 'tool', 'lib'].map((way) => [way, '3c4d'])) });
  expect(changesIn('')).toStrictEqual({ come: [], changed: [], gone: [], instead: [], ids: new Map() });
});

it('a file is in the way where a file comes or a folder has to be, and so is a folder with something in it', async () => {
  put('.env', 'src', 'data/deep/mine.csv', 'docs/a.md');
  mkdirSync(path.join(root, 'nothing/in it'), { recursive: true });
  expect(await inTheWay(root, changes(['.env', 'new.txt', 'src/deep/a.ts', 'src/b.ts', 'data', 'nothing', 'docs/b.md']))).toStrictEqual(['src', '.env', 'data']);
});

it('what goes itself is not, whatever letters it is written in, and neither is the folder of another repository', async () => {
  put('Readme.md', 'was-file', 'was-folder/a.ts', 'vendor/lib.c');
  expect(await inTheWay(root, changes(['README.md', 'was-file/a.ts', 'was-folder', 'vendor'], 'Readme.md', 'was-file', 'was-folder/a.ts'))).toStrictEqual([]);
  put('was-folder/mine.ts');
  expect(await inTheWay(root, changes(['was-folder'], 'was-folder/a.ts'))).toStrictEqual(['was-folder']);
});

it('whoever holds a file only for a moment is waited for, one that is not there is held by nobody, and all of them stay as they are', async () => {
  put('a.txt', 'b.txt');
  const before = await standsOf(root, ['a.txt', 'b.txt', 'gone.txt']);
  const real = await vi.importActual<typeof disk>('node:fs/promises');
  /** What Windows says about the first file, one time after the other. */
  let says = ['EBUSY'];
  vi.mocked(disk.rename).mockImplementation(async (from, to) => {
    const code = String(from).endsWith('a.txt') ? says.shift() : undefined;
    if (code !== undefined) throw Object.assign(new Error('no'), { code });
    await real.rename(from, to);
  });
  expect(await heldOpen(root, ['a.txt', 'b.txt', 'gone.txt'])).toStrictEqual([]);
  says = ['EBUSY', 'EPERM'];
  expect(await heldOpen(root, ['a.txt', 'b.txt'])).toStrictEqual(['a.txt']);
  expect(await standsOf(root, ['a.txt', 'b.txt', 'gone.txt'])).toStrictEqual(before);
});

it('the letters of a name stay as the person has written them', async () => {
  put('README.md');
  expect(await heldOpen(root, ['Readme.md'])).toStrictEqual([]);
  expect(readdirSync(root)).toStrictEqual(['README.md']);
});

it.runIf(process.platform === 'win32')('a library that is in use can get another name, and nobody can take it away: so it is held. A text that somebody reads is not', async () => {
  const library = path.join(root, 'tool.dll');
  copyFileSync(path.join(path.dirname(createRequire(import.meta.url).resolve('node-pty/package.json')), 'prebuilds/win32-x64/conpty.node'), library);
  expect(await heldOpen(root, ['tool.dll'])).toStrictEqual([]);
  const program = spawn(process.execPath, ['-e', 'process.dlopen({ exports: {} }, process.argv[1]); console.log("in use"); setInterval(() => undefined, 1000)', library], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  await once(program.stdout, 'data');
  expect(await heldOpen(root, ['tool.dll'])).toStrictEqual(['tool.dll']);
  program.kill();
  await once(program, 'exit');
  // Somebody reads it, and lets everybody do with it what they like.
  put('a.txt');
  vi.mocked(disk.open).mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'EBUSY' }));
  expect(await heldOpen(root, ['a.txt'])).toStrictEqual([]);
});

it('whoever has written a file, put another one there or taken it away is seen by how it stands', async () => {
  put('written.txt', 'other.txt', 'gone.txt', 'same.txt', 'spare.txt');
  const ways = ['written.txt', 'other.txt', 'gone.txt', 'same.txt', 'new.txt'];
  const before = await standsOf(root, ways);
  writeFileSync(path.join(root, 'written.txt'), 'something else');
  renameSync(path.join(root, 'spare.txt'), path.join(root, 'other.txt'));
  rmSync(path.join(root, 'gone.txt'));
  put('new.txt');
  const after = await standsOf(root, ways);
  expect(ways.filter((way) => before.get(way) !== after.get(way))).toStrictEqual(['written.txt', 'other.txt', 'gone.txt', 'new.txt']);
});
