import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { ask } from '../../programs/ask';
import { isRealGit } from './git';

vi.mock('../../programs/ask');

it('the git every Mac has is one only when the tools of its makers are there too. Any other is taken as it is', async () => {
  const tools = mkdtempSync(path.join(tmpdir(), 'gripterm-tools-')).replaceAll('\\', '/');
  const door = async (): Promise<boolean> => await isRealGit('/usr/bin/git', {});
  vi.mocked(ask).mockResolvedValue(`${tools}\n`);
  expect([await isRealGit('/opt/homebrew/bin/git', {}), vi.mocked(ask).mock.calls.length, await door()]).toStrictEqual([true, 0, false]);
  mkdirSync(path.join(tools, 'usr/bin'), { recursive: true });
  writeFileSync(path.join(tools, 'usr/bin/git'), '');
  expect(await door()).toBe(true);
  vi.mocked(ask).mockResolvedValue(null);
  expect(await door()).toBe(false);
  rmSync(tools, { recursive: true });
});
