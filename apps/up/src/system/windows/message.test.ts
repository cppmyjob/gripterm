import { expect, it, vi } from 'vitest';
import { showMessage } from './message';
import type { askWindows as realAsk } from './ask-windows';
import { ON_WINDOWS } from '../../testing/this-system';

/** No test opens a window in front of somebody. */
const askWindows = vi.hoisted(() => vi.fn<typeof realAsk>());
vi.mock('./ask-windows', () => ({ askWindows }));

it.runIf(ON_WINDOWS)('a message is given to Windows as it is, waits until it has been read, and lies above the other windows', async () => {
  let read = (_answer: string): void => undefined;
  askWindows.mockReturnValue(new Promise((resolve) => { read = resolve; }));
  let over = false;
  const shown = showMessage('Say "no" & go', { A: '1' }).then(() => { over = true; });
  expect(askWindows.mock.lastCall?.[0]).toMatchObject({ given: { GRIPTERM_SAYS: 'Say "no" & go' }, env: { A: '1' } });
  // 48 is the sign beside the words, 4096 the place above the others.
  expect(askWindows.mock.lastCall?.[0].words).toContain(', 4144)');
  expect(over).toBe(false);
  read('');
  await shown;
  expect(over).toBe(true);
});
