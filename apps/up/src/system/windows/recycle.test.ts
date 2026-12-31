import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { recycle } from './recycle';
import * as windows from './ask-windows';
import { ON_WINDOWS } from '../../testing/this-system';

const ENV = process.env as Record<string, string>;
let root = '';
const at = (way: string): string => path.join(root, way);
beforeAll(() => { root = mkdtempSync(path.join(tmpdir(), 'gripterm-recycle-')); });
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

/** Nothing is put into the real bin by a test: it belongs to the person at this computer. */
describe.runIf(ON_WINDOWS)('the Recycle Bin', () => {
  it.each([
    ['off', 'The Recycle Bin is switched off for this disk. It stays where it is.'],
    ['80270037', 'It is too large for the Recycle Bin. It stays where it is.'],
    ['8027003A', 'There is no Recycle Bin for this place. It stays where it is.'],
    ['80270024', 'Windows did not move it to the Recycle Bin (80270024). A program may hold it. It stays where it is.'],
    [null, 'Windows did not move it to the Recycle Bin. A program may hold it. It stays where it is.'],
    // It says that all is well, and the file is still there.
    ['00000000', 'Windows did not move it to the Recycle Bin (00000000). A program may hold it. It stays where it is.'],
  ])('what it does not take stays, and the person hears why: %s', async (said, refused) => {
    writeFileSync(at('a.txt'), '');
    const asks = vi.spyOn(windows, 'askWindows').mockResolvedValueOnce(said);
    expect(await recycle(at('a.txt'), ENV)).toStrictEqual({ refused });
    expect(asks.mock.lastCall?.[0].given).toStrictEqual({ GRIPTERM_FILE: at('a.txt') });
    asks.mockRestore();
  });

  it('what is gone has been taken, and what was not there cannot be', async () => {
    writeFileSync(at('b.txt'), '');
    const asks = vi.spyOn(windows, 'askWindows').mockImplementationOnce(async () => { rmSync(at('b.txt')); return await Promise.resolve('00000000'); });
    expect(await recycle(at('b.txt'), ENV)).toBeNull();
    expect(await recycle(at('b.txt'), ENV)).toStrictEqual({ refused: 'It is not there any more.' });
    asks.mockRestore();
  });

  it('a file far too large for any of them is really refused, and is still there', async () => {
    // A terabyte that takes no room: only its end is written down.
    const { open } = await import('node:fs/promises');
    const { execFileSync } = await import('node:child_process');
    const file = at('large.bin');
    writeFileSync(file, '');
    execFileSync('fsutil', ['sparse', 'setflag', file], { windowsHide: true });
    const handle = await open(file, 'r+');
    await handle.truncate(1_099_511_627_776);
    await handle.close();
    expect(await recycle(file, ENV)).toStrictEqual({ refused: 'It is too large for the Recycle Bin. It stays where it is.' });
    expect(existsSync(file)).toBe(true);
  });
});
