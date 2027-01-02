import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { key, lay, openPage, page, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const notice = (): string | null => root().querySelector('.notice')?.textContent ?? null;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  await openPage();
  await lay([terminal(1)]);
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

it('what the program could not write or read is said in the window, until the person goes on after they had the time to read it', async () => {
  const words = 'The notes about a file could not be read. It was put aside: C:\\data\\remarks\\a1.json';
  program.say({ kind: 'trouble', words });
  await page.whenStable();
  const seen = [notice()];
  // They may be writing just now.
  for (const ms of [0, 9000, 1000]) {
    vi.setSystemTime(Date.now() + ms);
    await key('KeyA');
    seen.push(notice());
  }
  expect(seen).toStrictEqual([words, words, words, null]);
});
