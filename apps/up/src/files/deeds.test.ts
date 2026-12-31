import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { here } from '../system/here';
import { deeds } from './deeds';
import { Reach } from './reach';
import { ON_WINDOWS } from '../testing/this-system';

let root = '';
const at = (...ways: readonly string[]): string => path.join(root, ...ways);
let knows: ReturnType<typeof deeds>;
beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'gripterm-deeds-'));
  mkdirSync(at('shop/.git'), { recursive: true });
  mkdirSync(at('shop/src/deep'), { recursive: true });
  for (const file of ['shop/a.txt', 'shop/taken.txt']) writeFileSync(at(file), file);
  knows = deeds({ reach: new Reach(() => []), env: process.env as Record<string, string>, roots: () => [at('shop')] });
});
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

const TAKEN = { refused: 'This name is taken.' };
const WRONG = { refused: here.says.wrongName };
/** A Mac lets a file be called so. */
const ONLY_ON_A_MAC = ['con', 'a?.txt', 'point.'];
const KEPT = { refused: 'What keeps the versions of the files stays as it is.' };
const WORKS = { refused: 'A terminal works in this folder, so it stays as it is.' };

describe('something new', () => {
  it('is made with the folders before it, and over nothing', async () => {
    expect(await knows.make({ folder: at('shop'), name: 'docs/plans/new.md', what: 'file' })).toStrictEqual({ path: at('shop/docs/plans/new.md') });
    expect(await knows.make({ folder: at('shop'), name: ' empty ', what: 'folder' })).toStrictEqual({ path: at('shop/empty') });
    expect([readFileSync(at('shop/docs/plans/new.md'), 'utf8'), existsSync(at('shop/empty'))]).toStrictEqual(['', true]);
    expect([await knows.make({ folder: at('shop'), name: 'taken.txt', what: 'file' }), await knows.make({ folder: at('shop'), name: 'taken.txt', what: 'folder' }), await knows.make({ folder: at('shop'), name: 'src', what: 'folder' })]).toStrictEqual([TAKEN, TAKEN, TAKEN]);
    expect(readFileSync(at('shop/taken.txt'), 'utf8')).toBe('shop/taken.txt');
  });

  it.each(['', '  ', '..', '../a.txt', 'a//b', ...(ON_WINDOWS ? ONLY_ON_A_MAC : [])])('not with a name that is none: "%s"', async (name) => {
    expect(await knows.make({ folder: at('shop'), name, what: 'file' })).toStrictEqual(WRONG);
  });

  it('not among what keeps the versions, nor where a file stands in the way, nor where nobody looks', async () => {
    expect(await knows.make({ folder: at('shop'), name: '.git/hooks/x', what: 'file' })).toStrictEqual(KEPT);
    expect(await knows.make({ folder: at('shop'), name: 'taken.txt/x', what: 'file' })).toHaveProperty('refused');
    expect(await knows.make({ folder: '\\\\server\\share', name: 'x', what: 'file' })).toStrictEqual({ refused: 'Gripterm does not look there.' });
  });
});

describe.runIf(process.platform === 'win32')('another name', () => {
  it('is given in the same place, and the same one again is no work', async () => {
    writeFileSync(at('shop/old.txt'), 'mine');
    expect(await knows.rename({ path: at('shop/old.txt'), name: 'new name.txt' })).toStrictEqual({ path: at('shop/new name.txt') });
    expect(await knows.rename({ path: at('shop/new name.txt'), name: 'new name.txt' })).toStrictEqual({ path: at('shop/new name.txt') });
    expect([existsSync(at('shop/old.txt')), readFileSync(at('shop/new name.txt'), 'utf8')]).toStrictEqual([false, 'mine']);
  });

  it('over nothing, not somewhere else, and not for what has to stay', async () => {
    const rename = async (file: string, name: string): Promise<unknown> => await knows.rename({ path: at(file), name });
    expect([await rename('shop/a.txt', 'taken.txt'), await rename('shop/a.txt', 'src/a.txt'), await rename('shop/a.txt', '..'), await rename('shop/.git', 'x'), await rename('shop/src', '.git'), await rename('shop', 'x')]).toStrictEqual([TAKEN, WRONG, WRONG, KEPT, KEPT, WORKS]);
  });
});

it('to the Recycle Bin goes what may go, and why not is said', async () => {
  const takes = vi.spyOn(here, 'recycle').mockResolvedValueOnce(null).mockResolvedValueOnce({ refused: 'It is too large for the Recycle Bin. It stays where it is.' });
  const recycle = async (file: string): Promise<unknown> => await knows.recycle({ path: at(file) });
  expect([await recycle('shop/a.txt'), await recycle('shop/src'), await recycle('shop/.git/config'), await recycle('shop')]).toStrictEqual([{}, { refused: 'It is too large for the Recycle Bin. It stays where it is.' }, KEPT, WORKS]);
  expect(takes.mock.calls.map(([file]) => file)).toStrictEqual([at('shop/a.txt'), at('shop/src')]);
  takes.mockRestore();
});
