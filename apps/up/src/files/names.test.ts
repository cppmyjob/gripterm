import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Git } from '../git/git';
import { Keepers } from './keepers';
import { allNames } from './names';
import { Reach } from './reach';
import { walk } from './walk';
import { NOBODY } from '../testing/shops';
import { PATIENT, clear } from '../testing/patience';

vi.setConfig(PATIENT);

const ENV = NOBODY;
let root = '';
const at = (way: string): string => path.join(root, way);
const put = (...ways: readonly string[]): void => { for (const way of ways) { mkdirSync(path.dirname(at(way)), { recursive: true }); writeFileSync(at(way), ''); } };
const git = (folder: string, ...args: readonly string[]): void => { execFileSync('git', args, { cwd: at(folder), env: ENV, stdio: 'pipe', windowsHide: true }); };
const repository = (folder: string): void => { mkdirSync(at(folder), { recursive: true }); git(folder, 'init', '-q', '-b', 'main'); };

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-names-')));
  repository('part');
  put('part/p.ts');
  git('part', 'add', '-A');
  git('part', 'commit', '-qm', 'Part');
  repository('shop');
  put('shop/src/a.ts', 'shop/gone.ts', 'shop/\u043F\u043B\u0430\u043D.md');
  writeFileSync(at('shop/.gitignore'), 'left/\n');
  git('shop', 'add', '-A');
  git('shop', '-c', 'protocol.file.allow=always', 'submodule', '-q', 'add', at('part'), 'lib/part');
  git('shop', 'commit', '-qm', 'First');
  rmSync(at('shop/gone.ts'));
  put('shop/new.ts', 'shop/left/out.ts');
  repository('shop/vendor/tool');
  put('shop/vendor/tool/t.ts');
  repository('shop/left/unseen');
  put('shop/left/unseen/u.ts', 'plain/notes/n.md', 'plain/node_modules/x/x.js');
  repository('plain/deep/inner');
  put('plain/deep/inner/i.ts');
});
afterAll(async () => { await clear(root); });

const names = async (...folders: readonly string[]): Promise<readonly string[]> => {
  const all = await allNames(folders, { git: new Git({ find: async () => await Promise.resolve('git'), env: ENV }), reach: new Reach(() => []), keepers: new Keepers(at('home')) });
  return all.map(({ path: folder, files }) => `${path.relative(root, folder).replaceAll('\\', '/')}: ${[...files].sort().join(' ')}`);
};

describe('the names of all files', () => {
  it('as git knows them, also in the repositories that lie in this one, and without what it leaves out or what is gone', async () => {
    expect(await names(at('shop'))).toStrictEqual(['shop: .gitignore .gitmodules new.ts src/a.ts \u043F\u043B\u0430\u043D.md', 'shop/lib/part: p.ts', 'shop/vendor/tool: t.ts']);
  });

  it('or as they lie there, where nobody keeps them, and git again where it does', async () => {
    expect(await names(at('plain'))).toStrictEqual(['plain: notes/n.md', 'plain/deep/inner: i.ts']);
  });

  it('each folder once, however often it is named, and none in a place nobody looks at', async () => {
    expect(await names(at('shop/vendor/tool'), at('shop'), at('SHOP'), '\\\\server\\share')).toHaveLength(process.platform === 'win32' ? 3 : 4);
  });
});

it('a folder that is gone has nothing in it', async () => {
  expect(await walk(at('nowhere'), 9)).toStrictEqual({ files: [], repositories: [] });
});

it('a folder that holds very much is not walked to its end', async () => {
  put(...Array.from({ length: 9 }, (_, file) => `much/${file}/a.txt`), 'much/b.txt');
  expect((await walk(at('much'), 4)).files).toStrictEqual(['b.txt', '0/a.txt', '1/a.txt', '2/a.txt']);
});
