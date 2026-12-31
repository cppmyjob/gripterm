import { expect, it, vi } from 'vitest';
import { askMac } from './ask-mac';
import { toFront } from './to-front';

vi.mock('./ask-mac');

it('a window is before all others only when the Mac says so afterwards', async () => {
  vi.mocked(askMac).mockResolvedValueOnce('yes').mockResolvedValueOnce('').mockResolvedValueOnce(null);
  expect([await toFront(77), await toFront(77), await toFront(77)]).toStrictEqual([true, false, false]);
  expect(vi.mocked(askMac).mock.calls[0]?.[0]).toMatchObject({ given: { GRIPTERM_PID: '77' } });
});
