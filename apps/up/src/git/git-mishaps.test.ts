import type { ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { Git } from './git';
import { PATIENT } from '../testing/patience';

vi.setConfig(PATIENT);

const started = vi.hoisted((): ChildProcess[] => []);
vi.mock('node:child_process', async (original) => {
  const all = await original<{ readonly spawn: typeof spawn }>();
  return { ...all, spawn: (...how: Parameters<typeof spawn>): ChildProcess => { const program = all.spawn(...how); started.push(program); return program; } };
});
// As on a computer where nobody may ask who has started whom.
vi.mock('../system/windows/end-tree', () => ({ endTree: async (): Promise<readonly number[]> => await Promise.resolve([]) }));
vi.mock('../system/mac/end-tree', () => ({ endTree: async (): Promise<readonly number[]> => await Promise.resolve([]) }));

it('git itself is ended also where nobody can find out what it has started', async () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'gripterm-git-mishaps-'));
  const stop = new AbortController();
  // What it has started ends by itself, and is not in the folder.
  const answer = new Git({ find: async () => await Promise.resolve('git'), env: process.env as Record<string, string> })
    .go(folder, ['-c', 'alias.waits=!cd / && echo waits >&2 && sleep 5', 'waits'], { env: process.env as Record<string, string>, stop: stop.signal, hears: () => { stop.abort(); } });
  expect(await answer).toStrictEqual({ refused: 'It was stopped.' });
  await expect.poll(() => started.at(-1)?.signalCode, { timeout: 40_000 }).toBe('SIGTERM');
  rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 1000 });
});
