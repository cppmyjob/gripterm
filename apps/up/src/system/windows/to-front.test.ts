import { beforeEach, expect, it, vi } from 'vitest';
import type { askWindows as realAsk } from './ask-windows';
import { toFront } from './to-front';

/** No test moves the windows of somebody. */
const askWindows = vi.hoisted(() => vi.fn<typeof realAsk>());
vi.mock('./ask-windows', () => ({ askWindows }));
beforeEach(() => { askWindows.mockReset(); });

it('asks Windows for the window of that program, and is in front only when Windows says so', async () => {
  for (const said of ['yes', '', null]) askWindows.mockResolvedValueOnce(said);
  expect([await toFront(42, { A: '1' }), await toFront(42, {}), await toFront(42, {})]).toStrictEqual([true, false, false]);
  expect(askWindows.mock.calls[0]?.[0]).toMatchObject({ given: { GRIPTERM_PID: '42' }, env: { A: '1' } });
});
