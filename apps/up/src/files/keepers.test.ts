import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Keepers } from './keepers';

let root = '';
const at = (...parts: readonly string[]): string => path.join(root, ...parts);
beforeAll(() => {
  root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-keepers-')));
  for (const folder of ['shop-api/.git', 'shop-api/src/deep', 'shop-web/src', 'old/.svn', 'old/src', 'plain/a', 'home/.git', 'home/notes']) mkdirSync(at(folder), { recursive: true });
  // A second working folder of a repository has a file there.
  writeFileSync(at('shop-web/.git'), 'gitdir: elsewhere');
});
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

it('what keeps the versions of a folder is found in it or above it', async () => {
  const keepers = new Keepers(at('home'));
  expect(await keepers.above(at('shop-api/src/deep'))).toStrictEqual({ path: at('shop-api'), keeper: 'git' });
  expect(await keepers.above(at('shop-web'))).toStrictEqual({ path: at('shop-web'), keeper: 'git' });
  expect(await keepers.above(at('old/src'))).toStrictEqual({ path: at('old'), keeper: 'svn' });
  expect(await keepers.above(at('plain/a'))).toBeNull();
});

it('a home that is kept makes no project of what lies in it', async () => {
  const keepers = new Keepers(at('home'));
  expect([await keepers.above(at('home/notes')), await keepers.above(at('home'))]).toStrictEqual([null, { path: at('home'), keeper: 'git' }]);
});
