import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { NOBODY, at, closeShops, copy, openShops } from '../testing/shops';
import { Git } from './git';
import { removeLeftLocks } from './left-lock';

const git = new Git({ find: async () => await Promise.resolve('git'), env: NOBODY });
const NAME = 'refs/remotes/origin/main';
beforeAll(openShops);
afterAll(closeShops);

it('a lock that a git of ours has left goes. One that was there before stays, and one that somebody gives back in a moment is not ours', async () => {
  copy('shop');
  const lock = at(`shop/.git/${NAME}.lock`);
  mkdirSync(at('shop/.git/refs/remotes/origin'), { recursive: true });
  // The disk counts the time a little differently.
  const begun = Date.now() - 100;
  await removeLeftLocks(git, at('shop'), { names: ['HEAD', NAME], since: begun });
  writeFileSync(lock, '');
  await removeLeftLocks(git, at('shop'), { names: ['HEAD', NAME], since: Date.now() + 60_000 });
  expect(existsSync(lock)).toBe(true);
  const busy = removeLeftLocks(git, at('shop'), { names: ['HEAD', NAME], since: begun });
  await new Promise((resolve) => { setTimeout(resolve, 500); });
  rmSync(lock);
  writeFileSync(lock, 'of somebody else');
  await busy;
  expect(existsSync(lock)).toBe(true);
  await removeLeftLocks(git, at('shop'), { names: ['HEAD', NAME], since: begun });
  expect(existsSync(lock)).toBe(false);
  // Outside of any repository there is none.
  await expect(removeLeftLocks(git, at('.'), { names: ['HEAD', NAME], since: begun })).resolves.toBeUndefined();
});
