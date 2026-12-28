import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Listed } from '@gripterm/protocol';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Git } from '../git/git';
import { Folders, MOST_ENTRIES } from './folders';
import { Reach } from './reach';

const git = new Git({ find: async () => await Promise.resolve('git'), env: process.env as Record<string, string> });
const asks = vi.spyOn(git, 'text');
let folders = new Folders(git, new Reach(() => []));
let root = '';
beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'gripterm-folders-'));
  execFileSync('git', ['init', '-q'], { cwd: root, windowsHide: true });
  for (const folder of ['src', 'Docs', 'node_modules', 'many', '.svn', 'inner/.git']) mkdirSync(path.join(root, folder), { recursive: true });
  for (const file of ['file10.ts', 'file9.ts', 'README.md', '.env', 'Thumbs.db']) writeFileSync(path.join(root, file), '');
  symlinkSync(path.join(root, 'src'), path.join(root, 'link'), 'junction');
  symlinkSync(path.join(root, 'nowhere'), path.join(root, 'lost'), 'junction');
  writeFileSync(path.join(root, '.gitignore'), 'node_modules\n.env\n');
});
beforeEach(() => { folders = new Folders(git, new Reach(() => [])); asks.mockClear(); });
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

const lines = ({ entries }: Listed): readonly string[] => entries.map(({ name, isFolder, isIgnored, isRepository }) => `${name}${isFolder ? '/' : ''}${isIgnored ? ' ignored' : ''}${isRepository ? ' repository' : ''}`);

it('folders first, then files, as a person counts, and what git leaves out is marked', async () => {
  const listed = await folders.list(root);
  expect([lines(listed), listed.inAll, listed.trouble]).toStrictEqual([['Docs/', 'inner/ repository', 'link/', 'many/', 'node_modules/ ignored', 'src/', '.env ignored', '.gitignore', 'file9.ts', 'file10.ts', 'lost', 'README.md'], 12, null]);
});

it('git is asked about what is new and not again about the rest, until a minute is over', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  await folders.list(root);
  await folders.list(root);
  expect(asks).toHaveBeenCalledTimes(1);
  writeFileSync(path.join(root, 'new.ts'), '');
  expect(lines(await folders.list(root))).toContain('.env ignored');
  expect(asks.mock.calls.map(([, , given]) => given?.text)).toStrictEqual([expect.stringContaining('README.md'), 'new.ts']);
  rmSync(path.join(root, 'new.ts'));
  vi.setSystemTime(Date.now() + 60_000);
  await folders.list(root);
  expect(asks).toHaveBeenCalledTimes(3);
  vi.useRealTimers();
});

it('a very large folder is cut, and counted', async () => {
  for (let file = 0; file <= MOST_ENTRIES; file += 1) writeFileSync(path.join(root, 'many', `${file}.txt`), '');
  const { entries, inAll } = await folders.list(path.join(root, 'many'));
  expect([entries.length, inAll]).toStrictEqual([MOST_ENTRIES, MOST_ENTRIES + 1]);
});

it('a folder nobody can look into says why', async () => {
  const none = { entries: [], inAll: 0 };
  expect(await folders.list(path.join(root, 'nowhere'))).toStrictEqual({ ...none, path: path.join(root, 'nowhere'), trouble: 'This folder is not there any more.' });
  expect(await folders.list('\\\\server\\share')).toStrictEqual({ ...none, path: '\\\\server\\share', trouble: 'Gripterm does not look there.' });
});
