import type { NotNow } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Seen } from './look';
import { Repositories } from './repositories';

const seen = (head: string): Seen => ({ head, changed: [], nested: [], mine: new Map(), counted: new Map() });
let looks: { readonly root: string; readonly before: string | null | undefined; readonly count: boolean; readonly answer: (found: NotNow | Seen) => void }[] = [];
let works = false;
let all = new Repositories({ look: async () => await Promise.resolve(seen('')), works: () => false });
beforeEach(() => {
  vi.useFakeTimers();
  looks = [];
  works = false;
  all = new Repositories({ works: () => works, look: async (root, { before, count }) => await new Promise((resolve) => { looks.push({ root, before: before?.head, count, answer: resolve }); }) });
});
afterEach(() => { vi.useRealTimers(); });

async function answered(head: string): Promise<void> {
  looks.at(-1)?.answer(seen(head));
  await vi.advanceTimersByTimeAsync(0);
}

describe('looking at a repository', () => {
  it('the first one who asks waits a moment for it, and then asks again', async () => {
    const first = all.look('C:\\shop');
    await vi.advanceTimersByTimeAsync(300);
    expect([await first, all.of('C:\\shop')]).toMatchObject([300, { seen: null, trouble: null }]);
    const second = all.look('c:\\SHOP');
    await answered('one');
    expect([await second, all.of('C:\\shop').seen?.head, looks.length]).toStrictEqual([null, 'one', 1]);
  });

  it('without a reason nobody looks, and with one not before its time: until then what was seen is there', async () => {
    void all.look('/shop');
    await answered('one');
    expect([await all.look('/shop'), looks.length]).toStrictEqual([null, 1]);
    all.want('/shop');
    await vi.advanceTimersByTimeAsync(2000);
    expect([await all.look('/shop'), looks.length, all.of('/shop').seen?.head]).toStrictEqual([3000, 1, 'one']);
    await vi.advanceTimersByTimeAsync(3000);
    const next = all.look('/shop');
    await answered('two');
    expect([await next, looks.length, looks[1]?.before, all.of('/shop').seen?.head]).toStrictEqual([null, 2, 'one', 'two']);
  });

  it('while an agent works there half a minute goes by, and no lines are counted', async () => {
    works = true;
    void all.look('/shop');
    await answered('one');
    all.want('/shop');
    await vi.advanceTimersByTimeAsync(5000);
    expect([await all.look('/shop'), looks.map(({ count }) => count)]).toStrictEqual([25_000, [false]]);
    works = false;
    const next = all.look('/shop');
    await answered('two');
    expect([await next, looks[1]?.count]).toStrictEqual([null, true]);
  });

  it('what the person has done themselves is looked at once, also after a look that had begun before', async () => {
    void all.look('/shop');
    const [one, other] = [all.lookNow('/shop'), all.lookNow('/shop')];
    await answered('before it');
    expect(looks).toHaveLength(2);
    await answered('after it');
    await Promise.all([one, other]);
    expect([looks.length, all.of('/shop').seen?.head]).toStrictEqual([2, 'after it']);
  });

  it('when git refuses its words are there, and what was seen before stays', async () => {
    void all.look('/shop');
    await answered('one');
    const next = all.lookNow('/shop');
    looks.at(-1)?.answer({ refused: 'index file corrupt' });
    await next;
    expect(all.of('/shop')).toMatchObject({ seen: { head: 'one' }, trouble: 'index file corrupt' });
    const last = all.lookNow('/shop');
    await answered('two');
    await last;
    expect(all.of('/shop')).toMatchObject({ seen: { head: 'two' }, trouble: null });
  });

  it('a reason may hold for several of them', async () => {
    for (const root of ['/shop', '/api']) { void all.look(root); await answered(root); }
    all.wantWhere((root) => root === '/api');
    expect([await all.look('/shop'), await all.look('/api')]).toStrictEqual([null, 5000]);
  });
});
