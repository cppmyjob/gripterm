import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const main = vi.hoisted(() => vi.fn<(args: readonly string[]) => Promise<number>>());
const tooOld = vi.hoisted(() => vi.fn<(version: string) => string | null>());
vi.mock('./main', () => ({ main }));
vi.mock('./node-version', () => ({ tooOld }));
beforeEach(() => {
  vi.resetModules();
  main.mockReset();
  tooOld.mockReturnValue(null);
});
afterEach(() => { vi.restoreAllMocks(); });

it('gives the command line to the program and its answer to the system', async () => {
  main.mockResolvedValue(3);
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'gripterm', 'up']);
  await import('./bin');
  await vi.waitFor(() => { expect(exit).toHaveBeenCalledWith(3); }, 40_000);
  expect(main).toHaveBeenCalledWith(['up']);
});

it('a Node that is too old hears why, and the program is not even read: it would not understand it', async () => {
  tooOld.mockImplementation((version) => `not with ${version}`);
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  const complained = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  await import('./bin');
  expect([complained.mock.calls, exit.mock.calls, main.mock.calls]).toStrictEqual([[[`not with ${process.versions.node}\n`]], [[1]], []]);
});
