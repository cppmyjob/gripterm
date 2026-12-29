import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as disk from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { copy, openShops, closeShops, at } from '../testing/shops';
import { git } from '../testing/trips';
import { removeLeftLocks } from './left-lock';
import { PATIENT, clear } from '../testing/patience';

vi.setConfig(PATIENT);

vi.mock('node:fs/promises', async (original) => { const all = await original<typeof disk>(); return { ...all, stat: vi.fn(all.stat) }; });

let root = '';
let lock = '';
beforeAll(() => { root = mkdtempSync(path.join(tmpdir(), 'gripterm-left-lock-')); lock = path.join(root, 'main.lock'); openShops(); });
afterAll(async () => { await clear(root); await closeShops(); });
beforeEach(() => { vi.mocked(disk.stat).mockClear(); });

/** Git tells where the locks are. */
const told = (...names: readonly string[]): Parameters<typeof removeLeftLocks>[0] => ({ text: async () => await Promise.resolve(`${names.join('\n')}\n`) });
// The disk counts the time a little differently.
const begun = (): number => Date.now() - 100;

it('a lock that a git of ours has left goes, and one that was there before stays', async () => {
  await removeLeftLocks(told('HEAD.lock', 'main.lock'), root, { names: [], since: begun() });
  writeFileSync(lock, '');
  await removeLeftLocks(told('HEAD.lock', 'main.lock'), root, { names: [], since: Date.now() + 60_000 });
  expect(existsSync(lock)).toBe(true);
  await removeLeftLocks(told('HEAD.lock', 'main.lock'), root, { names: [], since: begun() });
  expect(existsSync(lock)).toBe(false);
});

it('one that somebody gives back in a moment is not ours, and neither is the next one there', async () => {
  writeFileSync(lock, '');
  const busy = removeLeftLocks(told('main.lock'), root, { names: [], since: begun() });
  // It has seen the first one, and waits.
  await vi.waitFor(() => { expect(disk.stat).toHaveBeenCalled(); }, 40_000);
  await vi.mocked(disk.stat).mock.results[0]?.value;
  rmSync(lock);
  writeFileSync(lock, 'of somebody else');
  await busy;
  expect(existsSync(lock)).toBe(true);
});

it('git knows where they are, also of a branch, and outside of any repository there is none', async () => {
  copy('shop');
  const locks = ['HEAD', 'refs/remotes/origin/main'].map((name) => at(`shop/.git/${name}.lock`));
  const since = begun();
  for (const one of locks) writeFileSync(one, '');
  await removeLeftLocks(git, at('shop'), { names: ['HEAD', 'refs/remotes/origin/main'], since });
  expect(locks.map((one) => existsSync(one))).toStrictEqual([false, false]);
  await expect(removeLeftLocks(git, at('.'), { names: ['HEAD'], since })).resolves.toBeUndefined();
});
