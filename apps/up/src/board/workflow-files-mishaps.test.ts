import { statSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkflowFiles } from './workflow-files';

vi.mock('node:fs', async (original) => ({ ...await original<object>(), statSync: vi.fn() }));
vi.mock('node:fs/promises', () => ({ readFile: vi.fn(), readdir: vi.fn(), stat: vi.fn() }));
afterEach(() => { vi.resetAllMocks(); });

const failure = (code?: string): Error => Object.assign(new Error(`${code}: open 'C:\\Users\\Ann\\workflows\\shop.json'`), { code });
const ABOUT = { isFile: () => true, mtimeMs: 1, ctimeMs: 1, size: 1, ino: 1 };

it('a file somebody holds is tried again until it opens, and that is said once. One that goes between two looks is not there', async () => {
  vi.mocked(readdir).mockResolvedValue(['shop.json'] as never);
  vi.mocked(stat).mockResolvedValue(ABOUT as never);
  vi.mocked(readFile).mockRejectedValue(failure('EBUSY'));
  const files = new WorkflowFiles('/data');
  const held = await files.look();
  expect(held).toStrictEqual([{ id: 'shop', workflow: null, wrong: { why: 'Another program holds this file. Try again in a moment.', line: null } }]);
  expect(await files.look()).toBe(held);
  // The page may be on another computer, so it does not hear where the files lie.
  for (const [code, why] of [['EIO', 'This file cannot be opened (EIO).'], [undefined, 'This file cannot be opened (nobody says why).']] as const) {
    vi.mocked(readFile).mockRejectedValue(failure(code));
    expect(await files.look()).toMatchObject([{ wrong: { why } }]);
  }
  vi.mocked(readFile).mockResolvedValue(Buffer.from('{"stages":["Plan"]}'));
  expect(await files.look()).toMatchObject([{ workflow: { stages: [{ name: 'Plan' }] }, wrong: null }]);
  vi.mocked(stat).mockRejectedValue(failure('ENOENT'));
  expect(await files.look()).toStrictEqual([]);
});

it('a file that lets nobody near it is not written, and that is said', async () => {
  vi.mocked(readdir).mockResolvedValue(['shop.json'] as never);
  vi.mocked(stat).mockResolvedValue(ABOUT as never);
  vi.mocked(readFile).mockResolvedValue(Buffer.from('{"stages":["Plan"]}'));
  const files = new WorkflowFiles('/data');
  const before = await files.look();
  vi.mocked(statSync).mockImplementation(() => { throw failure('EBUSY'); });
  expect(files.keep(before, before.map((lane) => ({ ...lane })))).toBe('Another program holds this file. Try again in a moment.');
});
