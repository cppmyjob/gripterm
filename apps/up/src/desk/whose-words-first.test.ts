import { phraseFor } from '@gripterm/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PHRASE, toldAgent } from '../testing/told-agent';

/** With the clock in the hand of the test. */
const world = (...how: Parameters<typeof toldAgent>): ReturnType<typeof toldAgent> & { readonly wait: (ms?: number) => Promise<void> } => ({ ...toldAgent(...how), wait: async (ms = 1000) => { await vi.advanceTimersByTimeAsync(ms); } });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('what the person has sent comes after what the agent is to begin with and that it may go on, and before the news of others. Words of their own that come meanwhile keep nothing in the line', async () => {
  const toSend = { text: '/code', of: 'stage' } as const;
  const [all, late] = [world({ firstWords: 'Hello', toSend, stands: { at: null, mayGo: true } }), world({}, { takes: (line) => line })];
  all.teller.look();
  await all.wait();
  all.become({ stands: { at: null }, isDone: true, isCalled: false, answered: null });
  all.teller.look();
  await all.wait();
  expect(all.did.filter((one) => !one.includes('\\r'))).toStrictEqual(['gripterm: Hello', `gripterm: ${phraseFor({ mail: [], news: null, mayGo: true })}`, 'person: /code', `gripterm: ${PHRASE}`]);
  // The news of another one stands in the line, and is not sent yet.
  late.teller.look();
  await late.wait(50);
  late.become({ begun: true, toSend });
  await late.wait(300);
  expect(late.did).toStrictEqual([`gripterm: ${PHRASE}`, 'gripterm: "\\r"']);
});
