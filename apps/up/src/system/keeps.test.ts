import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it.each([['win32', false], ['darwin', true]])('the keeper of a terminal on %s looks after those its program has left: %s', async (platform, looksAfter) => {
  vi.stubGlobal('process', Object.create(process, { platform: { value: platform } }));
  const { keeps } = await import('./keeps');
  expect(typeof keeps?.endConsole === 'function').toBe(looksAfter);
});
