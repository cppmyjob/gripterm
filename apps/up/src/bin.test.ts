import { afterEach, expect, it, vi } from 'vitest';

const main = vi.hoisted(() => vi.fn<(args: readonly string[]) => Promise<number>>());
vi.mock('./main', () => ({ main }));
afterEach(() => { vi.restoreAllMocks(); });

it('gives the command line to the program and its answer to the system', async () => {
  main.mockResolvedValue(3);
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'gripterm', 'up']);
  await import('./bin');
  await vi.waitFor(() => { expect(exit).toHaveBeenCalledWith(3); });
  expect(main).toHaveBeenCalledWith(['up']);
});
