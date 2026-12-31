import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Drives } from './drives';

/** What is looked at here is how Windows has it, on whichever system the test runs. */
vi.mock('../system/here', async (original) => ({ ...await original<object>(), here: (await import('../system/windows')).WINDOWS }));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('a drive that does not answer is asked once, and nothing on it is looked at', async () => {
  const asked: string[] = [];
  const drives = new Drives(async (root) => { asked.push(root); return await new Promise(() => undefined); });
  const answers = Promise.all([drives.answers('Z:\\a.ts'), drives.answers('z:\\b.ts'), drives.answers('/work/a.ts')]);
  await vi.advanceTimersByTimeAsync(1000);
  expect([await answers, asked]).toStrictEqual([[false, false, true], ['Z:\\']]);
});

it('one that is not there says so at once, and nobody has to wait for that', async () => {
  vi.useRealTimers();
  expect(await new Drives().answers('Q:\\a.ts')).toBe(true);
});

it('after a minute it is asked again: it may have woken up', async () => {
  let isAwake = false;
  const drives = new Drives(async () => await (isAwake ? Promise.resolve() : new Promise(() => undefined)));
  const first = drives.answers('Z:\\a.ts');
  await vi.advanceTimersByTimeAsync(60_000);
  isAwake = true;
  expect([await first, await drives.answers('Z:\\a.ts')]).toStrictEqual([false, true]);
});
